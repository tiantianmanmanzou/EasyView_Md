/**
 * Patch @file-viewer/pptx worker geometry for OOXML roundRect.
 *
 * Upstream `t6` treats adj/50000 as a fraction of half-width AND half-height, so
 * wide/tall roundRects become ellipses. OOXML uses the short side (ss):
 *   r = min(w, h) * adj / 100000
 * with upstream n = adj / 50000 ⇒ r = min(w, h) * n / 2.
 */

const MARKER = '/* easyview-pptx-roundrect-ss */';

const T6_ORIGINAL =
  'function t6(e,t,n,a,s,i){var r,c,h,o;i=="cornr1"?(r=0,c=0,h=0,o=n):i=="cornr2"?(r=n,c=a,h=a,o=n):i=="cornrAll"?(r=n,c=n,h=n,o=n):i=="diag"&&(r=n,c=a,h=n,o=a);var u;return s=="round"?u="M0,"+(t/2+(1-c)*(t/2))+" Q0,"+t+" "+c*(e/2)+","+t+" L"+(e/2+(1-h)*(e/2))+","+t+" Q"+e+","+t+" "+e+","+(t/2+t/2*(1-h))+"L"+e+","+t/2*o+" Q"+e+",0 "+(e/2+e/2*(1-o))+",0 L"+e/2*r+",0 Q0,0 0,"+t/2*r+" z":s=="snip"&&(u="M0,"+r*(t/2)+" L0,"+(t/2+t/2*(1-c))+"L"+c*(e/2)+","+t+" L"+(e/2+e/2*(1-h))+","+t+"L"+e+","+(t/2+t/2*(1-h))+" L"+e+","+o*(t/2)+"L"+(e/2+e/2*(1-o))+",0 L"+e/2*r+",0 z"),u}';

/** Circular corners from short-side adj (n = adj/50000). Snip path unchanged. */
const T6_PATCHED =
  `${MARKER}function t6(e,t,n,a,s,i){var r,c,h,o;i=="cornr1"?(r=0,c=0,h=0,o=n):i=="cornr2"?(r=n,c=a,h=a,o=n):i=="cornrAll"?(r=n,c=n,h=n,o=n):i=="diag"&&(r=n,c=a,h=n,o=a);var u;if(s=="round"){var ss=Math.min(e,t),rtl=Math.min(ss/2,ss*(r||0)/2),rbl=Math.min(ss/2,ss*(c||0)/2),rbr=Math.min(ss/2,ss*(h||0)/2),rtr=Math.min(ss/2,ss*(o||0)/2);u="M0,"+(t-rbl)+" Q0,"+t+" "+rbl+","+t+" L"+(e-rbr)+","+t+" Q"+e+","+t+" "+e+","+(t-rbr)+" L"+e+","+rtr+" Q"+e+",0 "+(e-rtr)+",0 L"+rtl+",0 Q0,0 0,"+rtl+" z"}else s=="snip"&&(u="M0,"+r*(t/2)+" L0,"+(t/2+t/2*(1-c))+"L"+c*(e/2)+","+t+" L"+(e/2+e/2*(1-h))+","+t+"L"+e+","+(t/2+t/2*(1-h))+" L"+e+","+o*(t/2)+"L"+(e/2+e/2*(1-o))+",0 L"+e/2*r+",0 z");return u}`;

const ADJ_ORIGINAL =
  'ce=="adj1"?(Le=D(C[z],["attrs","fmla"]),Qe=parseInt(Le.substr(4))/5e4):ce=="adj2"&&(ke=D(C[z],["attrs","fmla"]),qe=parseInt(ke.substr(4))/5e4)';

const ADJ_PATCHED =
  'ce=="adj"||ce=="adj1"?(Le=D(C[z],["attrs","fmla"]),Qe=parseInt(Le.substr(4))/5e4):ce=="adj2"&&(ke=D(C[z],["attrs","fmla"]),qe=parseInt(ke.substr(4))/5e4)';

export function isPptxWorkerRoundRectPatched(source: string): boolean {
  return source.includes(MARKER);
}

/**
 * Rewrite pptx.worker.js so roundRect corners follow OOXML short-side radius.
 * Idempotent. Throws when the upstream worker no longer matches expected anchors.
 */
export function patchPptxWorkerSource(source: string): string {
  if (isPptxWorkerRoundRectPatched(source)) return source;

  if (!source.includes(T6_ORIGINAL)) {
    throw new Error(
      'PPTX roundRect patch needs review: expected t6() geometry helper missing from pptx.worker.js',
    );
  }

  let next = source.replace(T6_ORIGINAL, T6_PATCHED);
  if (next.includes(ADJ_ORIGINAL)) {
    next = next.split(ADJ_ORIGINAL).join(ADJ_PATCHED);
  }
  return next;
}
