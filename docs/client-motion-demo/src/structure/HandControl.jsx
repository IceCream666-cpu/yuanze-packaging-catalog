import React, {useEffect, useRef, useState} from 'react';
import {Hand} from 'lucide-react';
import {createPortal} from 'react-dom';

let inputScript;
function loadHandInput() {
  if (window.PackagingHandInput) return Promise.resolve(window.PackagingHandInput);
  if (!inputScript) inputScript = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      inputScript = null;
      script.remove();
      reject(new Error('Hand input unavailable'));
    };
    script.src = import.meta.env.BASE_URL + 'assets/hand-input/hand-input.js';
    script.onload = () => window.PackagingHandInput ? resolve(window.PackagingHandInput) : fail();
    script.onerror = fail;
    document.head.append(script);
  });
  return inputScript;
}

const messages = {
  waiting: ['正在启动，请允许使用摄像头', 'Starting. Allow camera access when prompted.'],
  searching: ['请将一只手放入镜头', 'Hold one hand in front of the camera.'],
  open: ['张掌 · 已展开', 'Open palm · exploded'],
  fist: ['握拳 · 已合拢', 'Fist · assembled'],
  neutral: ['已识别手掌 · 移动可旋转', 'Hand detected · move to rotate'],
  pinch: ['已抓取 · 靠近可放大', 'Grabbed · move closer to zoom'],
  denied: ['摄像头权限未开启。允许访问后可重试。', 'Camera access is blocked. Allow it and try again.'],
  missing: ['未找到可用摄像头，请连接后重试。', 'No camera found. Connect a camera and try again.'],
  failed: ['摄像头或手势识别暂不可用，可重试。', 'Camera or tracking unavailable. Try again.'],
};

export default function HandControl({zh, apiRef, helpRef, jumpTo}) {
  const session = useRef(null);
  const jump = useRef(jumpTo);
  jump.current = jumpTo;
  const [status, setStatus] = useState('off');

  function end(next = 'off') {
    const active = session.current;
    session.current = null;
    active?.controller.abort();
    active?.stop?.();
    apiRef.current?.releaseGrab();
    setStatus(next);
  }

  useEffect(() => {
    const hidden = () => {if (document.hidden && session.current) end();};
    const leave = () => {if (session.current) end();};
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);

  async function toggle() {
    if (session.current) {end(); return;}
    const active = {controller: new AbortController(), stop: null};
    session.current = active;
    setStatus('waiting');
    let previous = null;
    let grab = null;
    const fail = error => {
      if (session.current !== active) return;
      end(error?.name === 'NotAllowedError' ? 'denied' : error?.name === 'NotFoundError' ? 'missing' : 'failed');
    };
    try {
      const input = await loadHandInput();
      if (session.current !== active) return;
      const stop = await input.start({
        signal: active.controller.signal,
        onFrame(frame) {
          if (session.current !== active) return;
          const scene = apiRef.current;
          if (!scene) return;
          if (frame?.pose !== 'pinch' && grab) {scene.releaseGrab(); grab = null;}
          if (!frame) {previous = null; setStatus('searching'); return;}
          const {pose, x, y} = frame;
          // Slow cameras still drive motion. Re-anchor only on a positional or depth jump.
          const jumped = frame.rebase && previous && (Math.hypot(x - previous.x, y - previous.y) > .16 ||
            Math.abs(Math.log(frame.span / previous.span)) > .55);
          if (pose !== previous?.pose) {
            if (pose === 'open') jump.current(1, false);
            if (pose === 'fist') jump.current(0, false);
          }
          if (pose === 'pinch') {
            const px = frame.pinchX ?? x, py = frame.pinchY ?? y;
            if (grab && jumped) {
              // A slow frame can cover a large motion. Keep the existing view at reacquisition.
              grab.x += px - (previous.pinchX ?? previous.x);
              grab.y += py - (previous.pinchY ?? previous.y);
              grab.span *= frame.span / previous.span;
            }
            grab ??= {x: px, y: py, span: frame.span};
            scene.setGrab(px - grab.x, py - grab.y, frame.span / grab.span || 1);
          } else if (!jumped && previous && previous.pose !== 'pinch' && pose !== 'fist') {
            scene.orbitHand(x - previous.x, y - previous.y);
          }
          setStatus(pose);
          previous = frame;
        },
        onError: fail,
      });
      if (session.current !== active) {stop(); return;}
      active.stop = stop;
      setStatus(value => value === 'waiting' ? 'searching' : value);
    } catch (error) {fail(error);}
  }

  const active = Boolean(session.current);
  const control = active ? (zh ? '关闭手势' : 'Stop gestures') : (zh ? '开启手势' : 'Enable gestures');
  const guide = zh ? '握拳合拢，张掌展开。移动手掌旋转，捏住抓取，靠近放大。' : 'Make a fist to assemble, open your palm to explode. Move to rotate. Pinch to grab and move closer to zoom.';
  return <div className="packaging-hand-control">
    <button type="button" className="packaging-hand-toggle" onClick={toggle} aria-label={control} aria-pressed={active}
      title={control + ' · ' + (zh ? '摄像头画面仅在本机处理' : 'Camera stays on this device')}>
      <Hand size={17} aria-hidden="true"/><span>{zh ? '手势' : 'Gestures'}</span>
    </button>
    {status !== 'off' && helpRef?.current && createPortal(<div className="packaging-hand-panel">
      <p className="packaging-hand-status" role="status">{messages[status]?.[zh ? 0 : 1]}</p>
      {active && <details><summary>{zh ? '手势说明' : 'Gesture guide'}</summary><p>{guide}</p></details>}
    </div>, helpRef.current)}
  </div>;
}
