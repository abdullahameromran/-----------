/** Original vector assets, shared by the public site, clinic and owner screens. */
export function BrandMark() {
  return (
    <img
      className="ws-brandmark"
      src="/brand/wisal-icon.svg"
      width={48}
      height={48}
      alt=""
      aria-hidden="true"
    />
  );
}

export function BrandWordmark({ inverse = false }: { inverse?: boolean }) {
  return (
    <img
      className="ws-wordmark"
      src={`/brand/wisal-wordmark${inverse ? "-light" : ""}.svg`}
      width={84}
      height={38}
      alt="وصال"
    />
  );
}
