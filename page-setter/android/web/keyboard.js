// Enter, as some keyboards of phones send it.

/**
 * A keyboard may put the word that it has just put together and Enter in as one text. No page can keep the browser from putting that in, and the browser leaves
 * the cursor in the old line. So it is made good as soon as the word is finished, ahead of whatever is typed next.
 * before() is called ahead of such a text and returns the work that makes it good, which gets the text.
 */
export function wordAndEnter(box, before) {
  let work, text, ended, timer;
  const mend = () => {
    if (!ended) return;
    const go = work;
    clearTimeout(timer); work = undefined; ended = false;
    go(text);
  };
  for (const name of ['beforeinput', 'compositionstart', 'keydown']) box.addEventListener(name, mend, true);
  box.addEventListener('beforeinput', (e) => { if (!e.cancelable && (work || /\n/.test(e.data))) { work ??= before(); text = e.data; } }, true);
  box.addEventListener('compositionend', () => { if (work) { ended = true; timer = setTimeout(mend); } }, true);
}
