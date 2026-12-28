/**
 * Bringing what is drawn on the page up to date by changing only what differs. From one frame to the
 * next that is a few attributes, of hundreds of elements. Putting in all of it anew has the browser
 * read, lay out and paint everything again, which takes a tablet longer than a frame lasts.
 */

/** Make `now` what `next` is, and return it, or `next` itself where they are not the same kind of thing. What is taken from `next` is moved, not copied. */
export function patch(now: Element, next: Element): Element {
  // What lies over a picture is changed by the page itself (over-picture.ts), which counts on a new one for every frame.
  if (now.nodeName !== next.nodeName || now.getAttribute('data-etoki-id') !== next.getAttribute('data-etoki-id') || next.getAttribute('data-etoki-role') === 'over-picture') return next;
  for (const { name, value } of [...next.attributes]) if (now.getAttribute(name) !== value) now.setAttribute(name, value);
  if (now.attributes.length !== next.attributes.length) for (const { name } of [...now.attributes]) if (!next.hasAttribute(name)) now.removeAttribute(name);
  let at = now.firstChild;
  for (let from = next.firstChild; from !== null; ) {
    const following = from.nextSibling;
    if (at === null) now.append(from);
    else {
      const after: ChildNode | null = at.nextSibling;
      if (at instanceof Element && from instanceof Element) {
        const kept = patch(at, from);
        if (kept !== at) at.replaceWith(kept);
      } else if (at.nodeType !== from.nodeType) at.replaceWith(from);
      else if (at.nodeValue !== from.nodeValue) at.nodeValue = from.nodeValue;
      at = after;
    }
    from = following;
  }
  while (at !== null) {
    const after: ChildNode | null = at.nextSibling;
    at.remove();
    at = after;
  }
  return now;
}
