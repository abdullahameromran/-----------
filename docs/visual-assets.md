# العناصر الطبية في صفحة وصال

## رسومات مساحة الكشف والوصفة

- `public/images/visit-consultation.png`: لوحة فحص طبية وعدسة، تُستخدم في عنوان تفاصيل الكشف.
- `public/images/visit-prescription.png`: كبسولات وبطاقة طبية، تُستخدم في عنوان الوصفة.
- أُنشئت الصورتان بأداة Imagegen المدمجة، وحُفظتا داخل المشروع بصيغة PNG مع قناة شفافية. يعمل عرضهما دون اتصال بالإنترنت، ويجهّز Next.js المقاس المناسب للشاشة.
- الرموز الصغيرة لمراحل الشكوى والفحص والتشخيص والخطة من Lucide، مع طبقات وإضاءة في CSS لإعطائها عمقًا بصريًا. الصور والحركة زخرفية ولا تعرض نتائج أو توصيات طبية.

## العناصر العامة

- الأصل: إنشاء باستخدام أداة Imagegen المدمجة، وليس مسار CLI.
- ملف المشروع: `public/images/anatomical-skull.webp`.
- حُوّلت الصورة إلى WebP مع الحفاظ على الشفافية لتقليل حجم التحميل.
- الصورة تصوّر فني تشريحي، وليست أداة تشخيص. الميل والحركة وتأثير الأشعة تأثيرات بصرية في CSS، وليست عارضًا لملف ثلاثي الأبعاد.
- إضافات الصفحة: `public/images/anatomical-heart.webp` و`public/images/stethoscope.webp`، أُنشئتا أيضًا بأداة Imagegen المدمجة مع الحفاظ على الشفافية عند التحويل إلى WebP.
- الجزيء المصغر مبني مباشرة بـ CSS باستخدام كرات ووصلات في فضاء ثلاثي الأبعاد، وليس ملف صورة. شكله زخرفي ولا يمثل تركيبًا كيميائيًا بعينه.
- حركة الإضافات تتوقف خارج نطاق الشاشة، وتحترم إعداد تقليل الحركة. القلب يدعم الإيقاف اليدوي أيضًا.

## النص المستخدم لإنشاء الصورة

```text
Use case: stylized-concept. Asset type: transparent cutout hero visual for a premium Arabic medical clinic management website. Primary request: one sophisticated anatomically plausible human skull in polished porcelain-white and translucent icy-blue resin, upper cranium and complete mandible with subtle realistic teeth, three-quarter view facing toward the viewer's right. Entire skull isolated and fully within frame with breathing room. Premium medical visualization, photorealistic 3D studio render with beautiful depth and clean rounded bone contours. Restrained thin cyan rim highlights, soft diffused studio lighting from upper left, soft internal blue ambient occlusion, calm clinical mood. Skull only, no scene, no base, no ground, no surrounding objects, no blood, no gore, no horror, no text, no letters, no labels, no watermark. Genuinely transparent background with alpha. Aspect ratio square, centered object, high quality smooth surfaces with realistic subtle anatomical detail.
```

## القلب

```text
Use case: stylized-concept. Asset type: transparent cutout 3D medical illustration for an Arabic clinic software landing page. Primary request: a single elegant anatomically plausible human heart, aorta and major vessels visible, three-quarter anterior view. Sculptural medical model made from smooth porcelain-white and translucent icy-blue resin with subtle turquoise rim light, same premium studio aesthetic as a porcelain anatomical skull. Soft blue ambient occlusion emphasizes the surface, sophisticated realistic medical forms, clean and calm, soft diffused lighting. Centered entire isolated object including vessels with plenty of transparent space around every edge, square composition. No blood, no gore, no organic flesh colors, no horror, no text, no numbers, no symbols, no watermark, no hands, no base, no floor, no surrounding objects. Genuinely transparent alpha background. A refined high quality healthcare 3D render with beautiful volume and soft realistic shadows within the object.
```

## السماعة الطبية

```text
Use case: stylized-concept. Asset type: transparent cutout 3D medical object for a premium clinic management website CTA banner. Primary request: one beautiful stethoscope floating in a balanced loose U-shaped curve, complete including two silver earpieces with white ear tips, deep teal-blue rubber tube and a brushed silver circular chestpiece with a porcelain-white center. Three-quarter view, full object isolated and every part inside the frame, square composition, generous negative space around object. Smooth realistic 3D product visualization, premium soft studio lighting, icy-blue highlights, matte teal silicone, fine brushed metal material, a calm medical feel matching porcelain-white and icy-blue anatomical 3D imagery. No text, no logo, no watermark, no letters, no hands, no body, no base, no floor, no background props. Truly transparent alpha background.
```
