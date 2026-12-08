/* MediaPipe is imported only after the visitor enables camera control. */
(() => {
  'use strict';
  const vendor = new URL('vendor/', document.currentScript.src);
  const clamp = value => Math.max(0, Math.min(1, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  function handFrame(points, world, aspect, pinching) {
    // Image x and z are expressed in frame widths, and y in frame heights.
    const metric = points.map(p => ({x: p.x, y: p.y / aspect, z: p.z}));
    const hand = world?.length === 21 ? world : metric;
    const palm = [0, 5, 9, 13, 17].map(i => points[i]);
    const span = Math.max(0.001, distance(metric[0], metric[9]), distance(metric[5], metric[17]));
    const handSize = Math.max(0.001, distance(hand[0], hand[9]), distance(hand[5], hand[17]));
    let stretched = 0;
    let curled = 0;
    for (const root of [5, 9, 13, 17]) {
      const base = hand[root], joint = hand[root + 1], tip = hand[root + 3];
      // A straight finger has nearly collinear bones and a tip pointing away from the wrist.
      const upper = [joint.x - base.x, joint.y - base.y, joint.z - base.z];
      const lower = [tip.x - joint.x, tip.y - joint.y, tip.z - joint.z];
      const straight = (upper[0] * lower[0] + upper[1] * lower[1] + upper[2] * lower[2]) /
        Math.max(1e-8, Math.hypot(...upper) * Math.hypot(...lower));
      const reach = (distance(tip, hand[0]) - distance(joint, hand[0])) / handSize;
      if (straight > 0.52 && reach > 0.1) stretched++;
      if (straight < 0.28 || reach < -0.05) curled++;
    }
    const gap = distance(hand[4], hand[8]) / handSize;
    const screenGap = Math.hypot(metric[4].x - metric[8].x, metric[4].y - metric[8].y) / span;
    // The projected tips often touch before the estimated 3D fingertips meet.
    const touching = gap < (pinching ? 0.35 : 0.25) ||
      (screenGap < (pinching ? 0.26 : 0.2) && gap < (pinching ? 0.52 : 0.45));
    let pose = 'neutral';
    if (curled === 4 || (curled === 3 && stretched === 0 && gap > 0.28)) pose = 'fist';
    else if (touching) pose = 'pinch';
    else if (stretched >= 3 && curled === 0) pose = 'open';
    return {
      pose, span,
      x: clamp(1 - palm.reduce((sum, p) => sum + p.x, 0) / palm.length),
      y: clamp(palm.reduce((sum, p) => sum + p.y, 0) / palm.length),
      pinchX: clamp(1 - (points[4].x + points[8].x) / 2),
      pinchY: clamp((points[4].y + points[8].y) / 2)
    };
  }

  async function start({onFrame, onError, signal}) {
    if (signal?.aborted) throw new DOMException('Camera control cancelled', 'AbortError');
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException('Camera access requires HTTPS and a supported browser.', 'NotSupportedError');
    }
    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = true;
    let camera, detector, animationId, stopped = false, rejectAbort;
    let lastFrame = -Infinity, lastVideoTime = -1, lastSeen = -Infinity, hasHand = false;
    let candidate = 'neutral', confirmed = 'neutral', since = 0;
    function stop() {
      if (stopped) return;
      stopped = true;
      signal?.removeEventListener('abort', abort);
      cancelAnimationFrame(animationId);
      camera?.getTracks().forEach(track => track.stop());
      video.pause();
      video.srcObject = null;
      detector?.close();
    }
    function abort() {
      stop();
      rejectAbort(new DOMException('Camera control cancelled', 'AbortError'));
    }
    function failed(error) {
      if (stopped) return;
      stop();
      if (detector) onError?.(error);
      else rejectAbort(error);
    }
    function clearHand() {
      candidate = confirmed = 'neutral';
      if (hasHand) onFrame(null);
      hasHand = false;
    }
    function tick(now) {
      if (stopped) return;
      try {
        if (now - lastFrame >= 55 && video.readyState >= 2 && lastVideoTime !== video.currentTime) {
          lastFrame = now;
          lastVideoTime = video.currentTime;
          const result = detector.detectForVideo(video, now);
          if (result.landmarks[0]?.length === 21) {
            // Reacquiring a hand starts a new movement baseline for the viewer.
            if (hasHand && now - lastSeen > 220) clearHand();
            lastSeen = now;
            hasHand = true;
            const frame = handFrame(result.landmarks[0], result.worldLandmarks?.[0],
              video.videoWidth / video.videoHeight, confirmed === 'pinch');
            if (frame.pose !== candidate) {
              candidate = frame.pose;
              since = now;
            }
            if (now - since >= 95) confirmed = candidate;
            frame.pose = confirmed;
            onFrame(frame);
          } else {
            clearHand();
          }
        } else if (hasHand && now - lastSeen > 350) {
          clearHand();
        }
        if (!stopped) animationId = requestAnimationFrame(tick);
      } catch (error) {
        failed(error);
      }
    }
    async function initialize() {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: {facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}}
      });
      if (stopped) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      camera = stream;
      for (const track of camera.getVideoTracks()) {
        track.addEventListener('ended', () => failed(new DOMException('Camera disconnected', 'NotReadableError')), {once: true});
      }
      video.srcObject = camera;
      await video.play();
      if (stopped) return;
      const {FilesetResolver, HandLandmarker} = await import(new URL('vision_bundle.mjs', vendor));
      if (stopped) return;
      const files = await FilesetResolver.forVisionTasks(new URL('wasm', vendor).href);
      if (stopped) return;
      const task = await HandLandmarker.createFromOptions(files, {
        baseOptions: {modelAssetPath: new URL('hand_landmarker.task', vendor).href, delegate: 'CPU'},
        runningMode: 'VIDEO', numHands: 1
      });
      if (stopped) { task.close(); return; }
      detector = task;
      animationId = requestAnimationFrame(tick);
    }
    const cancelled = new Promise((_, reject) => { rejectAbort = reject; });
    signal?.addEventListener('abort', abort, {once: true});
    try {
      await Promise.race([initialize(), cancelled]);
      return stop;
    } catch (error) {
      stop();
      throw error;
    }
  }
  window.PackagingHandInput = {start};
})();
