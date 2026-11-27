'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';
import { useClinic } from './context';

export function ClinicLink({ href, ...props }: ComponentProps<typeof NextLink>) {
  const { scopeHref } = useClinic();
  const scoped = typeof href === 'string' ? scopeHref(href) : { ...href, pathname: href.pathname ? scopeHref(href.pathname) : href.pathname };
  return <NextLink {...props} href={scoped} />;
}
export function useClinicRouter() {
  const router = useRouter(); const { scopeHref } = useClinic();
  return { ...router, push: (href: string, options?: { scroll?: boolean }) => router.push(scopeHref(href), options), replace: (href: string, options?: { scroll?: boolean }) => router.replace(scopeHref(href), options) };
}
