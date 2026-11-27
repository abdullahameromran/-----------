'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { Activity, Move, Pause, Play, ScanLine } from 'lucide-react';

export function ClinicalVisual() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [scan, setScan] = useState(false);

  function tilt(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    sceneRef.current?.style.setProperty('--tilt-x', `${-y * 11}deg`);
    sceneRef.current?.style.setProperty('--tilt-y', `${x * 15}deg`);
  }

  function resetTilt() {
    sceneRef.current?.style.setProperty('--tilt-x', '0deg');
    sceneRef.current?.style.setProperty('--tilt-y', '0deg');
  }

  return <div ref={sceneRef} className={`clinical-visual ${paused ? 'is-paused' : ''} ${scan ? 'is-scan' : ''}`} onPointerMove={tilt} onPointerLeave={resetTilt}>
    <div className="visual-glow" aria-hidden="true" />
    <div className="visual-orbit orbit-outer" aria-hidden="true" />
    <div className="visual-orbit orbit-inner" aria-hidden="true" />
    <span className="visual-cross cross-top" aria-hidden="true">+</span><span className="visual-cross cross-bottom" aria-hidden="true">+</span>
    <div className="visual-meta"><span><span className="meta-mark" />رؤية أوضح للرعاية</span><span lang="en" dir="ltr">HUMAN / ANATOMY</span></div>
    <div className="skull-perspective"><div className="skull-float"><Image className="skull-image" src="/images/anatomical-skull.webp" alt="تصوّر فني ثلاثي الأبعاد لجمجمة بشرية بدرجات الأبيض والأزرق الطبي" width={800} height={800} sizes="(max-width: 640px) 360px, (max-width: 1000px) 440px, 560px" preload /><div className="skull-scan" aria-hidden="true" /></div></div>
    <div className="anatomy-label" aria-hidden="true"><span className="anatomy-leader" /><ScanLine size={17} /><div>تفاصيل تصنع الفارق<small>الدقة في كل خطوة</small></div></div>
    <div className="care-label" aria-hidden="true"><span><Activity size={21} /></span><div>الإنسان أولًا<small>وكل التفاصيل تتبعه</small></div><svg viewBox="0 0 70 28"><path d="M1 15h15l5-5 5 15 8-24 7 17 5-7 6 4h17" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg></div>
    <div className="visual-floor" aria-hidden="true" />
    <div className="visual-controls"><span><Move size={12} />حرّك المؤشر للاستكشاف</span><div><button type="button" className={scan ? 'active' : ''} aria-label="تبديل تأثير الأشعة" aria-pressed={scan} onClick={() => setScan(!scan)}><ScanLine size={15} /><span>أشعة</span></button><button type="button" aria-label={paused ? 'تشغيل حركة الجمجمة' : 'إيقاف حركة الجمجمة'} aria-pressed={paused} onClick={() => { resetTilt(); setPaused(!paused); }}>{paused ? <Play size={14} /> : <Pause size={14} />}</button></div></div>
  </div>;
}
