import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

function BlankCanvasWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const headline =
    typeof instance.settings.headline === 'string' ? instance.settings.headline : '';
  const body =
    typeof instance.settings.body === 'string' ? instance.settings.body : '';

  return (
    <div className="flex h-full w-full min-h-0 flex-col items-center justify-center gap-1.5 overflow-hidden text-center">
      {headline ? (
        <div
          className="text-[1.15em] font-semibold tracking-tight"
          style={{ color: resolvedTheme.textColor }}
        >
          {headline}
        </div>
      ) : null}
      {body ? (
        <p
          className="max-w-full whitespace-pre-wrap text-[0.82em] leading-relaxed"
          style={{ color: resolvedTheme.mutedColor }}
        >
          {body}
        </p>
      ) : !headline ? (
        <span
          className="text-[0.76em] opacity-60"
          style={{ color: resolvedTheme.mutedColor }}
        >
          Contenedor listo para personalizar en Diseño y CSS Propio
        </span>
      ) : null}
    </div>
  );
}

const blankCanvasDefinition: WidgetDefinition = {
  id: 'blank-canvas',
  name: 'Contenedor en Blanco',
  description: 'Lienzo minimalista listo para personalizar colores, tipografía y CSS propio',
  icon: 'Square',
  category: 'utilidades',
  defaultSize: { w: 6, h: 4 },
  minSize: { w: 3, h: 2 },
  maxSize: { w: 24, h: 12 },
  settingsSchema: [
    {
      key: 'headline',
      label: 'Título opcional',
      type: 'text',
      defaultValue: '',
      placeholder: 'Ej. Mi espacio personalizado',
    },
    {
      key: 'body',
      label: 'Texto opcional',
      type: 'text',
      defaultValue: '',
      placeholder: 'Texto libre o nota corta...',
    },
  ],
  component: BlankCanvasWidget,
};

export default blankCanvasDefinition;
