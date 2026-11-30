import BpmnViewer from 'bpmn-js/lib/Viewer';
import { layoutProcess } from 'bpmn-auto-layout';

class BpmnLayoutCache {
  static get(key: string) {
    return this.data.get(key);
  }

  static set(key: string, value: string) {
    this.data.set(key, value);
    if (this.data.size > this.maxSize) {
      const oldest = this.data.keys().next().value;
      if (oldest !== undefined) this.data.delete(oldest);
    }
  }

  private static maxSize = 20;
  private static data = new Map<string, string>();
}

function hasBpmnDiagramInterchange(source: string): boolean {
  return /<(?:\w+:)?BPMNDiagram\b/i.test(source) && /<(?:\w+:)?BPMNPlane\b/i.test(source);
}

export async function normalizeBpmnForRendering(source: string): Promise<string> {
  if (hasBpmnDiagramInterchange(source)) {
    return source;
  }

  const cached = BpmnLayoutCache.get(source);
  if (cached) return cached;

  const layouted = createLaneAwareBpmnDi(source) ?? await layoutProcess(source);
  BpmnLayoutCache.set(source, layouted);
  return layouted;
}

function createLaneAwareBpmnDi(source: string): string | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(source, 'application/xml');
  if (doc.querySelector('parsererror')) return null;

  const definitions = firstByLocalName(doc, 'definitions');
  const process = firstByLocalName(doc, 'process');
  const laneSet = firstByLocalName(doc, 'laneSet');
  if (!definitions || !process || !laneSet) return null;

  ensureNamespace(definitions, 'xmlns:bpmndi', 'http://www.omg.org/spec/BPMN/20100524/DI');
  ensureNamespace(definitions, 'xmlns:dc', 'http://www.omg.org/spec/DD/20100524/DC');
  ensureNamespace(definitions, 'xmlns:di', 'http://www.omg.org/spec/DD/20100524/DI');

  const lanes = childrenByLocalName(laneSet, 'lane');
  if (!lanes.length) return null;

  const laneByNodeId = new Map<string, Element>();
  lanes.forEach((lane) => {
    childrenByLocalName(lane, 'flowNodeRef').forEach((ref) => {
      const nodeId = (ref.textContent || '').trim();
      if (nodeId) laneByNodeId.set(nodeId, lane);
    });
  });

  const nodes = childrenByLocalNames(process, [
    'startEvent',
    'endEvent',
    'task',
    'userTask',
    'serviceTask',
    'manualTask',
    'scriptTask',
    'businessRuleTask',
    'exclusiveGateway',
    'parallelGateway',
    'inclusiveGateway',
  ]).filter((node) => node.getAttribute('id'));
  const flows = childrenByLocalName(process, 'sequenceFlow')
    .filter((flow) => flow.getAttribute('sourceRef') && flow.getAttribute('targetRef'));
  if (!nodes.length) return null;

  const nodeOrder = new Map<string, number>();
  nodes.forEach((node, index) => nodeOrder.set(node.getAttribute('id') || '', index));

  const laneIndex = new Map<Element, number>();
  lanes.forEach((lane, index) => laneIndex.set(lane, index));

  const laneHeight = 150;
  const left = 80;
  const top = 70;
  const columnGap = 190;
  const laneHeaderWidth = 130;
  const maxX = left + laneHeaderWidth + Math.max(1, nodes.length - 1) * columnGap + 220;
  const totalHeight = top + lanes.length * laneHeight + 40;

  const shapeBounds = new Map<string, { x: number; y: number; width: number; height: number }>();
  const bpmndi = 'http://www.omg.org/spec/BPMN/20100524/DI';
  const dc = 'http://www.omg.org/spec/DD/20100524/DC';
  const di = 'http://www.omg.org/spec/DD/20100524/DI';
  const processId = process.getAttribute('id') || 'Process';

  const diagram = doc.createElementNS(bpmndi, 'bpmndi:BPMNDiagram');
  diagram.setAttribute('id', `BPMNDiagram_${processId}`);
  const plane = doc.createElementNS(bpmndi, 'bpmndi:BPMNPlane');
  plane.setAttribute('id', `BPMNPlane_${processId}`);
  plane.setAttribute('bpmnElement', processId);
  diagram.appendChild(plane);

  lanes.forEach((lane, index) => {
    const laneId = lane.getAttribute('id') || `Lane_${index + 1}`;
    const bounds = {
      x: left,
      y: top + index * laneHeight,
      width: maxX - left - 40,
      height: laneHeight,
    };
    plane.appendChild(createShape(doc, bpmndi, dc, `${laneId}_di`, laneId, bounds));
  });

  nodes.forEach((node) => {
    const id = node.getAttribute('id') || '';
    const lane = laneByNodeId.get(id) || lanes[0];
    const row = laneIndex.get(lane) ?? 0;
    const index = nodeOrder.get(id) ?? 0;
    const size = getBpmnNodeSize(node);
    const bounds = {
      x: left + laneHeaderWidth + index * columnGap,
      y: top + row * laneHeight + Math.round((laneHeight - size.height) / 2),
      width: size.width,
      height: size.height,
    };
    shapeBounds.set(id, bounds);
    plane.appendChild(createShape(doc, bpmndi, dc, `${id}_di`, id, bounds, isGateway(node)));
  });

  flows.forEach((flow, index) => {
    const id = flow.getAttribute('id') || `Flow_${index + 1}`;
    const sourceId = flow.getAttribute('sourceRef') || '';
    const targetId = flow.getAttribute('targetRef') || '';
    const sourceBounds = shapeBounds.get(sourceId);
    const targetBounds = shapeBounds.get(targetId);
    if (!sourceBounds || !targetBounds) return;

    const edge = doc.createElementNS(bpmndi, 'bpmndi:BPMNEdge');
    edge.setAttribute('id', `${id}_di`);
    edge.setAttribute('bpmnElement', id);
    getWaypoints(sourceBounds, targetBounds).forEach((point) => {
      const waypoint = doc.createElementNS(di, 'di:waypoint');
      waypoint.setAttribute('x', String(point.x));
      waypoint.setAttribute('y', String(point.y));
      edge.appendChild(waypoint);
    });
    plane.appendChild(edge);
  });

  definitions.appendChild(diagram);
  return new XMLSerializer().serializeToString(doc);
}

function firstByLocalName(root: ParentNode, localName: string): Element | null {
  return Array.from(root.querySelectorAll('*')).find((element) => element.localName === localName) ?? null;
}

function childrenByLocalName(root: Element, localName: string): Element[] {
  return Array.from(root.children).filter((element) => element.localName === localName);
}

function childrenByLocalNames(root: Element, localNames: string[]): Element[] {
  const allowed = new Set(localNames);
  return Array.from(root.children).filter((element) => allowed.has(element.localName));
}

function ensureNamespace(element: Element, attr: string, value: string) {
  if (!element.hasAttribute(attr)) element.setAttribute(attr, value);
}

function isGateway(node: Element): boolean {
  return node.localName.toLowerCase().includes('gateway');
}

function getBpmnNodeSize(node: Element): { width: number; height: number } {
  if (node.localName.endsWith('Event')) return { width: 36, height: 36 };
  if (isGateway(node)) return { width: 50, height: 50 };
  return { width: 140, height: 70 };
}

function createShape(
  doc: XMLDocument,
  bpmndi: string,
  dc: string,
  id: string,
  bpmnElement: string,
  bounds: { x: number; y: number; width: number; height: number },
  isMarkerVisible = false,
): Element {
  const shape = doc.createElementNS(bpmndi, 'bpmndi:BPMNShape');
  shape.setAttribute('id', id);
  shape.setAttribute('bpmnElement', bpmnElement);
  if (isMarkerVisible) shape.setAttribute('isMarkerVisible', 'true');
  const dcBounds = doc.createElementNS(dc, 'dc:Bounds');
  dcBounds.setAttribute('x', String(bounds.x));
  dcBounds.setAttribute('y', String(bounds.y));
  dcBounds.setAttribute('width', String(bounds.width));
  dcBounds.setAttribute('height', String(bounds.height));
  shape.appendChild(dcBounds);
  return shape;
}

function getWaypoints(
  source: { x: number; y: number; width: number; height: number },
  target: { x: number; y: number; width: number; height: number },
): Array<{ x: number; y: number }> {
  const start = { x: source.x + source.width, y: source.y + source.height / 2 };
  const end = { x: target.x, y: target.y + target.height / 2 };
  if (Math.abs(start.y - end.y) < 2) return [start, end];

  const midX = Math.round((start.x + end.x) / 2);
  return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
}

export async function renderBpmnSvg(source: string): Promise<string> {
  const xml = await normalizeBpmnForRendering(source);
  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:600px;visibility:hidden';
  document.body.appendChild(container);
  try {
    const viewer = new BpmnViewer({ container });
    try {
      await viewer.importXML(xml);
      const { svg } = await viewer.saveSVG();
      if (!svg) throw new Error('BPMN renderer returned no SVG.');
      return svg;
    } finally {
      viewer.destroy();
    }
  } finally {
    container.remove();
  }
}
