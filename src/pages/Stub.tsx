export function Stub({ title, text }: { title: string; text: string }) {
  return (
    <main className="min-w-0 px-8 pt-7">
      <h1 className="text-2xl font-semibold tracking-[-0.01em]">{title}</h1>
      <p className="mt-4 text-muted">{text}</p>
    </main>
  );
}
