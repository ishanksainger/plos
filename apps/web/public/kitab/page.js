// thenispace.com/kitab: the Copy buttons and the looping clip. Nothing is fetched and nothing is sent anywhere.
(function () {
  'use strict';
  var toast = document.getElementById('toast'), timer = 0;
  function say(msg) {
    toast.textContent = msg; toast.classList.add('on');
    clearTimeout(timer); timer = setTimeout(function () { toast.classList.remove('on'); }, 2200);
  }
  // older phones: copy through a hidden text box
  function fallback(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.className = 'offscreen';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta); return ok;
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(text); });
    }
    return Promise.resolve(fallback(text));
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.copy') : null; if (!b) return;
    var src = document.querySelector(b.getAttribute('data-copy')); if (!src) return;
    var label = b.getAttribute('data-label') || b.textContent; b.setAttribute('data-label', label);
    copy(src.textContent).then(function (ok) {
      if (!ok) { say('Could not copy. Press and hold the words to copy them.'); return; }
      b.textContent = 'Copied'; b.classList.add('done'); say('Copied. Now paste it in Gemini.');
      setTimeout(function () { b.textContent = label; b.classList.remove('done'); }, 2200);
    });
  });

  // the clip: silent, loops, plays inline. With "reduce motion" on, it stays still and gets play controls.
  var v = document.getElementById('clip');
  if (v) {
    v.muted = true;
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) { v.removeAttribute('autoplay'); v.pause(); v.controls = true; }
    else { var p = v.play(); if (p && p.catch) p.catch(function () { v.controls = true; }); }
  }
})();
