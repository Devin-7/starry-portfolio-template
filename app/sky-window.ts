// Keep all five star anchors and the sampled brush field in the same painted space.
export function skyWindow(width: number, height: number) {
  const ratio = (width / height) / (1885 / 1410);
  const uSpan = Math.min(1, Math.max(.58, ratio));
  const vSpan = Math.min(1, Math.max(.66, 1/ratio));
  return { uSpan, vSpan, uStart:(1-uSpan)*.39, vStart:0 };
}
