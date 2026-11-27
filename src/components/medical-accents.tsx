'use client';

import Image from 'next/image';
import { useState } from 'react';
import { HeartPulse, Pause, Play } from 'lucide-react';

const atoms = [
  { x: -46, y: -29, z: 18, size: 48, tone: 'blue' },
  { x: 29, y: -56, z: -9, size: 34, tone: 'white' },
  { x: 45, y: 29, z: 24, size: 53, tone: 'teal' },
  { x: -31, y: 56, z: -19, size: 32, tone: 'white' },
];

export function MoleculeAccent() {
  return <div className="molecule-accent medical-art" data-medical-motion aria-hidden="true">
    <div className="molecule-halo" />
    <div className="molecule-structure">
      {[[0, 1], [0, 2], [2, 3]].map(([start, end]) => {
        const a = atoms[start];
        const b = atoms[end];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const length = Number(Math.hypot(dx, dy, dz).toFixed(2));
        const angle = Number((Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2));
        const depthAngle = Number((-Math.atan2(dz, Math.hypot(dx, dy)) * 180 / Math.PI).toFixed(2));
        return <span className="molecule-bond" key={`${start}-${end}`} style={{ width: length, marginLeft: -length / 2, transform: `translate3d(${(a.x + b.x) / 2}px, ${(a.y + b.y) / 2}px, ${(a.z + b.z) / 2}px) rotateZ(${angle}deg) rotateY(${depthAngle}deg)` }} />;
      })}
      {atoms.map((atom, i) => <span className={`molecule-atom atom-${atom.tone}`} key={i} style={{ width: atom.size, height: atom.size, marginLeft: -atom.size / 2, marginTop: -atom.size / 2, transform: `translate3d(${atom.x}px, ${atom.y}px, ${atom.z}px)` }} />)}
    </div>
    <span className="molecule-shadow" />
  </div>;
}

export function HeartVisual() {
  const [paused, setPaused] = useState(false);

  return <div className={`heart-art medical-art ${paused ? 'art-paused' : ''}`} data-medical-motion>
    <div className="heart-art-glow" aria-hidden="true" />
    <div className="heart-art-ring" aria-hidden="true" />
    <div className="heart-art-ring ring-small" aria-hidden="true" />
    <span className="heart-art-cross" aria-hidden="true">+</span>
    <div className="heart-art-image"><Image src="/images/anatomical-heart.webp" alt="قلب تشريحي بمظهر ثلاثي الأبعاد من البورسلين الأبيض والأزرق الجليدي" width={720} height={720} sizes="(max-width: 640px) 300px, (max-width: 1000px) 280px, 360px" /></div>
    <div className="heart-art-caption" aria-hidden="true"><HeartPulse size={17} /><div>الرعاية في قلب كل تفصيلة<small>من أول زيارة، لكل متابعة</small></div></div>
    <svg className="heart-ecg" viewBox="0 0 220 40" fill="none" aria-hidden="true"><path className="ecg-track" d="M1 24h44l9-7 8 15 12-29 12 34 10-18 7 5h116" /><path className="ecg-pulse" d="M1 24h44l9-7 8 15 12-29 12 34 10-18 7 5h116" /></svg>
    <button type="button" className="heart-motion-toggle" aria-label={paused ? 'تشغيل حركة القلب' : 'إيقاف حركة القلب'} aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? <Play size={13} /> : <Pause size={13} />}</button>
  </div>;
}

export function StethoscopeVisual() {
  return <div className="cta-medical-art medical-art" data-medical-motion aria-hidden="true">
    <div className="stethoscope-halo" />
    <Image className="stethoscope-image" src="/images/stethoscope.webp" alt="" width={480} height={480} sizes="(max-width: 640px) 150px, 240px" />
    <span className="stethoscope-spark">+</span>
  </div>;
}
