'use client';

import { useEffect } from 'react';

export function PageMotion() {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const targets = Array.from(document.querySelectorAll<HTMLElement>('.section-heading, .feature-card, .workflow-intro, .workflow-step, .security-art, .security-copy, .faq-layout > div, .cta-section, .preview-wrap, .value-strip .container'));
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer?.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -25px 0px' }) : null;

    if (!reduced.matches && observer) {
      targets.forEach(target => {
        target.classList.add('scroll-reveal');
        if (target.classList.contains('feature-card') || target.classList.contains('workflow-step')) {
          const siblings = Array.from(target.parentElement?.children || []);
          target.style.setProperty('--reveal-delay', `${siblings.indexOf(target) * 85}ms`);
        }
        observer.observe(target);
      });
    }

    const artTargets = Array.from(document.querySelectorAll<HTMLElement>('[data-medical-motion]'));
    const artObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      entries.forEach(entry => entry.target.setAttribute('data-art-in-view', String(entry.isIntersecting)));
    }, { threshold: 0.01, rootMargin: '60px' }) : null;
    artTargets.forEach(target => artObserver ? artObserver.observe(target) : target.setAttribute('data-art-in-view', 'true'));

    let scheduled = 0;
    const updateScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      document.documentElement.style.setProperty('--scroll-progress', `${max > 0 ? window.scrollY / max : 0}`);
      document.querySelector('.site-header')?.classList.toggle('is-scrolled', window.scrollY > 24);
      scheduled = 0;
    };
    const onScroll = () => { if (!scheduled) scheduled = requestAnimationFrame(updateScroll); };
    const onMotionChange = () => {
      if (reduced.matches) {
        targets.forEach(target => target.classList.add('is-visible'));
        observer?.disconnect();
      }
    };
    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    reduced.addEventListener('change', onMotionChange);
    return () => {
      observer?.disconnect();
      artObserver?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      reduced.removeEventListener('change', onMotionChange);
      cancelAnimationFrame(scheduled);
      targets.forEach(target => target.classList.remove('scroll-reveal', 'is-visible'));
    };
  }, []);

  return null;
}
