// thenispace.com/edit: the slider, the Copy buttons, the fold of the brief. Nothing is loaded, stored or sent. Without this file the page still reads whole.
(function () {
  'use strict';
  var doc = document, root = doc.documentElement, said = doc.getElementById('said'), timer = 0;
  root.classList.add('js');
  function say(t) { said.textContent = t; said.classList.add('on'); clearTimeout(timer); timer = setTimeout(function () { said.classList.remove('on'); }, 2600); }

  // ---- slider: my clip on the left, the finished film on the right
  var wipe = doc.getElementById('wipe'), range = wipe.querySelector('input'), touched = false;
  function put(v) { wipe.style.setProperty('--x', v + '%'); }
  range.addEventListener('input', function () { touched = true; put(range.value); });
  range.addEventListener('pointerdown', function () { touched = true; });
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // it sweeps once when it is first seen, so that everybody sees it can be moved
  function sweep() {
    var t0 = 0;
    function step(t) {
      if (touched) return; if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / 1700), v = 50 + 34 * Math.sin(k * Math.PI * 2) * (1 - k * .35);
      if (k === 1) v = 50; range.value = v; put(v); if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  if (!calm && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { io.disconnect(); setTimeout(sweep, 350); } }, { threshold: .55 });
    io.observe(wipe);
  }

  // ---- copy, also in browsers that do not give the clipboard (some in-app browsers)
  function byHand(text) {
    var a = doc.createElement('textarea'), ok = false; a.value = text; a.readOnly = true; a.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px';
    doc.body.appendChild(a); a.focus({ preventScroll: true }); a.select(); a.setSelectionRange(0, text.length);
    try { ok = doc.execCommand('copy'); } catch (e) { ok = false; }
    a.remove(); return ok;
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return byHand(text); });
    return Promise.resolve(byHand(text));
  }
  doc.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy]'); if (!b) return;
    var src = doc.querySelector(b.dataset.copy), text = src.id === 'link' ? 'https://thenispace.com/edit' : src.textContent.trim(), name = b.dataset.name || (b.dataset.name = b.textContent);
    b.style.minWidth = b.offsetWidth + 'px';
    copy(text).then(function (ok) {
      if (ok) { b.textContent = 'Copied'; say(b.dataset.said); setTimeout(function () { b.textContent = name; }, 2200); return; }
      if (src.id === 'words') open(true);
      var r = doc.createRange(), s = getSelection(); r.selectNodeContents(src); s.removeAllRanges(); s.addRange(r); b.focus({ preventScroll: true });
      say('This browser does not let me copy. The words are marked: press and hold them, then tap Copy.');
    });
  });

  // ---- the brief is long: folded at first, whole with one tap
  var paper = doc.getElementById('paper'), more = doc.getElementById('more');
  function open(o) { paper.classList.toggle('shut', !o); more.setAttribute('aria-expanded', String(o)); more.textContent = o ? 'Fold it again' : 'Show the whole brief'; }
  more.hidden = false; open(false);
  more.addEventListener('click', function () { var o = paper.classList.contains('shut'); open(o); if (!o) doc.getElementById('brief').scrollIntoView({ block: 'start' }); });
  doc.getElementById('words').addEventListener('focus', function () { if (this.matches(':focus-visible')) open(true); });
})();
