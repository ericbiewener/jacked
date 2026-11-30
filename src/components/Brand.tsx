export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

export function Brand() {
  return (
    <span className="brand">
      <BrandMark />
      Jacked
    </span>
  );
}
