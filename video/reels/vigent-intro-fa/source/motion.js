(() => {
  const { duration, cues, captions } = window.VIGENT_TIMING;
  const timeline = gsap.timeline({ paused: true });
  const timing = { settle: 0.31, cut: 0.34, card: 0.39 };
  const ease = { land: 'power3.out', glide: 'power2.inOut', exit: 'power2.in' };
  const opener = ['#notice-size', '#notice-price', '#notice-photo'];
  const rows = ['#queue-size', '#queue-price', '#queue-photo', '#queue-payment'];
  const playhead = { seconds: 0 };

  function enter(target, at, { x = 0, y = 18, scale = 1, duration = timing.settle } = {}) {
    timeline.fromTo(target, { opacity: 0, x, y, scale }, {
      opacity: 1,
      x: 0,
      y: 0,
      scale: 1,
      duration,
      ease: ease.land,
      immediateRender: false,
    }, at);
  }

  function leave(target, at, { x = 0, y = -15, scale = 1, duration = timing.cut } = {}) {
    timeline.to(target, { opacity: 0, x, y, scale, duration, ease: ease.exit }, at);
  }

  function tap(target, at, { x = 0, y = 0, scale = 1.028 } = {}) {
    timeline.to(target, { x, y, scale, duration: 0.15, ease: ease.land }, at);
    timeline.to(target, { x: 0, y: 0, scale: 1, duration: 0.29, ease: ease.glide }, at + 0.15);
  }

  // The approved opening is fully present at frame zero. The alerts settle individually.
  timeline.to(playhead, { seconds: duration, duration, ease: 'none' }, 0);
  gsap.set([
    '#queue-panel', ...rows, '#agent-title', '#agent-role', '#store-thread', '#stock-question', '#stock-response',
    '#product-card', '#support-thread', '#handoff-summary', '#end-lockup', '#end-cta',
  ], { opacity: 0 });
  gsap.set('#handoff-link', { scaleY: 0, opacity: 0 });
  gsap.set(['#queue-payment', '#stock-response'], { display: 'none' });

  tap(opener[0], cues.alertSize, { x: -10, y: 4, scale: 1.033 });
  tap(opener[1], cues.alertPrice, { x: 13, y: -8 });
  tap(opener[2], cues.alertPhoto, { x: -14, y: -8 });
  tap('#hook-accent', cues.accent, { scale: 1.044 });

  // The same three notifications fold into the shop's inbox.
  leave('#opening-hook', cues.queue - 0.25, { y: -20, duration: 0.29 });
  leave(opener[0], cues.queue - 0.15, { x: -28, y: 83, scale: 0.98, duration: 0.46 });
  leave(opener[1], cues.queue - 0.11, { x: 56, y: -278, scale: 0.9, duration: 0.42 });
  leave(opener[2], cues.queue - 0.04, { x: -42, y: -311, scale: 0.92, duration: 0.37 });
  leave('#opening', cues.queue + 0.04, { y: 0, duration: 0.46 });
  timeline.set('#queue-scene', { opacity: 1 }, cues.queue);
  enter('#queue-panel', cues.queue, { y: 24, scale: 0.976, duration: 0.41 });
  enter(rows[0], cues.queue + 0.08, { x: 19, y: 0 });
  enter(rows[1], cues.queue + 0.24, { x: 19, y: 0 });
  enter(rows[2], cues.queue + 0.43, { x: 19, y: 0 });
  tap(rows[1], cues.price, { scale: 1.016 });
  tap(rows[2], cues.photo, { scale: 1.016 });
  timeline.set('#queue-payment', { display: 'flex' }, cues.payment);
  enter('#queue-payment', cues.payment, { x: 14, y: 14, duration: timing.card });
  tap('#queue-payment .unread', cues.payment + 0.28, { scale: 1.7 });

  // The stock question stays the focal point from the inbox to its reply.
  tap('#queue-size', cues.agent - 0.5, { scale: 1.019 });
  leave('#queue-panel', cues.agent - 0.19, { y: -23, scale: 0.98, duration: 0.38 });
  timeline.set('#store-scene', { opacity: 1 }, cues.agent - 0.11);
  enter('#agent-title', cues.agent - 0.11, { y: 15, duration: 0.38 });
  enter('#agent-role', cues.role, { y: 12, duration: 0.28 });
  enter('#store-thread', cues.agent + 0.42, { y: 25, scale: 0.976, duration: 0.45 });
  enter('#stock-question', cues.agent + 1.04, { x: 14, y: 7 });
  tap('#store-thread .agent-online', cues.information, { scale: 1.72 });

  leave('#agent-title', cues.product - 0.25, { y: -17 });
  timeline.to('#store-thread', { y: -195, duration: 0.52, ease: ease.glide }, cues.product - 0.17);
  timeline.set('#stock-response', { display: 'block' }, cues.reply);
  enter('#stock-response', cues.reply, { x: -17, y: 13, duration: timing.settle });
  enter('#product-card', cues.card, { x: -8, y: 25, scale: 0.974, duration: 0.44 });
  tap('#product-stock', cues.stock, { scale: 1.047 });

  // Reopen the same payment message and show the summary arriving beside it.
  leave('#store-thread', cues.support - 0.11, { y: -222, scale: 0.985, duration: 0.36 });
  timeline.set('#support-scene', { opacity: 1 }, cues.support + 0.04);
  enter('#support-thread', cues.support + 0.04, { y: 25, scale: 0.977, duration: 0.43 });
  timeline.fromTo('#handoff-link', { opacity: 0, scaleY: 0 }, {
    opacity: 1, scaleY: 1, duration: 0.22, ease: ease.land, immediateRender: false,
  }, cues.handoff - 0.14);
  enter('#handoff-summary', cues.handoff, { y: 20, scale: 0.98, duration: timing.card });

  // Keep the final lockup readable after the final words.
  leave('#support-scene', cues.close - 0.09, { y: -13, duration: 0.42 });
  enter('#end-scene', cues.close, { y: 0, duration: 0.43 });
  enter('#end-lockup', cues.close + 0.05, { y: 13, scale: 0.984, duration: 0.48 });
  enter('#end-cta', cues.cta, { y: 14, scale: 0.982, duration: 0.36 });

  const captionLine = document.querySelector('#caption-line');
  for (const [start, end, text] of captions) {
    timeline.set(captionLine, { textContent: text, opacity: 1 }, start);
    timeline.set(captionLine, { opacity: 0 }, end);
  }

  timeline.time(0);
  window.__timelines = window.__timelines || {};
  window.__timelines['vigent-reel'] = timeline;
  window.vigentSeek = seconds => {
    timeline.time(Math.max(0, Math.min(duration, seconds)), false);
  };
  window.addEventListener('hf-seek', event => window.vigentSeek(event.detail.time));
})();
