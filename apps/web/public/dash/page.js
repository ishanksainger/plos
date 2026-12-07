// thenispace.com/dash: the copy buttons. Nothing is fetched and nothing is sent anywhere.
// Tests set window.__noClipboard = true: the text is then only kept in window.__copied (the computer's clipboard is not touched).
(function () {
  'use strict';
  var toast = document.getElementById('toast'), timer = 0;
  function say(msg) {
    toast.textContent = msg; toast.classList.add('on');
    clearTimeout(timer); timer = setTimeout(function () { toast.classList.remove('on'); }, 2200);
  }
  function fallback(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.className = 'offscreen';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta); return ok;
  }
  function copy(text) {
    window.__copied = text;
    if (window.__noClipboard) return Promise.resolve(true);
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
      if (!ok) { say('Could not copy. Select the text and copy it yourself.'); return; }
      b.textContent = b.getAttribute('data-done') || 'Copied'; b.classList.add('done'); say(b.textContent);
      setTimeout(function () { b.textContent = label; b.classList.remove('done'); }, 2200);
    });
  });
})();
