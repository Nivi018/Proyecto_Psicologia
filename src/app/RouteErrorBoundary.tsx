import { Component, type ReactNode } from 'react';

export class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <section className="mx-auto max-w-3xl space-y-3 px-4 py-12" role="alert">
        <h1 className="text-2xl font-semibold">No pudimos cargar esta sección</h1>
        <button className="rounded-md border px-4 py-2" onClick={() => window.location.reload()}>
          Recargar página
        </button>
      </section>
    );
  }
}
