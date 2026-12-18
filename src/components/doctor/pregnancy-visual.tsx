import { useId } from "react";
import { dateLabel, numberLabel } from "@/lib/clinic/types";
import { dueDate, gestation, type Pregnancy } from "@/lib/clinic/obstetrics";

// Symbolic illustration, independent of patient measurements.
export function StageArt({ stage }: { stage: number }) {
  const prefix = useId();
  const id = (name: string) => prefix + name;
  const fill = (name: string) => "url(#" + id(name) + ")";
  return <svg className="ob-orb" viewBox="0 0 200 200" aria-hidden="true">
    <defs>
      <radialGradient id={id("orb")} cx=".4" cy=".35" r=".65">
        <stop stopColor="#effffc"/><stop offset=".66" stopColor="#a5e6df"/>
        <stop offset=".91" stopColor="#5aaaaa"/><stop offset="1" stopColor="#bcf4e7"/>
      </radialGradient>
      <radialGradient id={id("clay")} cx=".35" cy=".26" r=".79">
        <stop stopColor="#fff2df"/><stop offset=".6" stopColor="#ffcbad"/><stop offset="1" stopColor="#d38578"/>
      </radialGradient>
      <linearGradient id={id("gloss")} x2=".45" y2="1">
        <stop stopColor="white" stopOpacity=".94"/><stop offset="1" stopColor="white" stopOpacity="0"/>
      </linearGradient>
      <filter id={id("depth")} x="-45%" y="-45%" width="190%" height="190%">
        <feDropShadow dx="2" dy="5" stdDeviation="5" floodColor="#1b656b" floodOpacity=".35"/>
      </filter>
    </defs>
    <circle cx="100" cy="100" r="87" fill={fill("orb")} stroke="#d5fff9" strokeWidth="2"/>
    <circle cx="100" cy="100" r="80" fill="none" stroke="white" strokeOpacity=".42"/>
    <g filter={fill("depth")} transform={"translate(100 100) scale(" + [0, .55, .8, 1][stage] + ") translate(-100 -100)"} fill={fill("clay")}>
      {stage === 1 ? <>
        <path d="M70 87C85 42 154 77 142 125C135 155 97 165 82 140Q124 143 101 101Z"/>
        <circle cx="84" cy="81" r="34"/>
        <ellipse cx="100" cy="115" rx="12" ry="8"/>
      </> : <>
        <path d="M115 68C143 60 168 111 145 143C134 160 103 168 88 150Q77 138 99 124C113 114 95 85 115 68Z"/>
        <path d="M72 99C64 92 62 87 64 80L60 76Q59 73 65 69C65 49 92 33 113 45C130 54 133 84 114 97C100 106 80 106 72 99Z"/>
        <path d="M75 79q5 4 10 0" fill="none" stroke="#884e4d" strokeLinecap="round" strokeWidth="2"/>
        <ellipse cx="105" cy="82" rx="6" ry="7"/>
        <path d="M125 99Q141 116 111 122L80 109Q71 99 86 97L109 105Q116 93 125 99Z"/>
        <path d="M121 141Q102 128 84 122Q76 120 72 134L65 150Q52 163 47 151Q46 146 53 140L57 117C60 106 70 104 81 107L113 119Q135 127 121 141Z"/>
        <path d="M129 147C121 162 92 146 82 134L62 120Q47 113 50 104Q53 98 63 104L84 111Q117 121 129 134Z"/>
      </>}
    </g>
    <ellipse cx="73" cy="50" rx="41" ry="16" transform="rotate(-32 73 50)" fill={fill("gloss")}/>
    <path d="M126 175Q163 163 175 122" fill="none" stroke="#defef8" strokeWidth="4" opacity=".72" strokeLinecap="round"/>
    <circle cx="45" cy="100" r="4" fill="#fff" opacity=".7"/><circle cx="146" cy="63" r="6" fill="#fff" opacity=".45"/>
  </svg>;
}

export function PregnancySummary({ pregnancy, asOf }: { pregnancy: Pregnancy; asOf: string }) {
  const age = gestation(pregnancy, asOf);
  if (!age) return null;
  const month = Math.floor(age.days / 30.44) + 1;
  return <div className="ob-summary">
    <div>
      <small>{["", "الثلث الأول", "الثلث الثاني", "الثلث الثالث"][age.trimester]}
        {month <= 9 ? " · الشهر " + numberLabel(month) + " تقريبًا" : ""}</small>
      <h3>{numberLabel(age.weeks)} أسبوع و{numberLabel(age.remainder)} يوم</h3>
      <div className="ob-progress" aria-hidden="true"><i style={{width: Math.min(100, age.days / 2.8) + "%"}} /></div>
      <div className="ob-scale"><span>٠</span><span>١٤</span><span>٢٨</span><span>٤٠ أسبوع</span></div>
      <p>الولادة المتوقعة <strong>{dateLabel(dueDate(pregnancy))}</strong></p>
      <small>{pregnancy.manualDue ? "الموعد محدد طبيًا" : "تقدير من آخر دورة • دورة ٢٨ يومًا"} · بحساب {dateLabel(asOf)}</small>
    </div>
    <div className="ob-figure"><StageArt stage={age.trimester}/><small>رسم توضيحي للمرحلة</small></div>
  </div>;
}
