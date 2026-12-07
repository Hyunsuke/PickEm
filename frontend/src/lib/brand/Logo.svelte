<script lang="ts">
  // Logo NOSTRA (docs/charte/). Le lettrage prend la couleur du texte, la pupille reste sodium.
  let { width = 128, label = 'NOSTRA' }: { width?: number; label?: string | null } = $props();
</script>

<svg
  {width}
  viewBox="-4 -4 206 48"
  role={label ? 'img' : undefined}
  aria-label={label ?? undefined}
  aria-hidden={label ? undefined : 'true'}
>
  <g fill="currentColor">
    <path d="M0 0h8v40H0zM20 0h8v40h-8zM0 0h8l20 40h-8z" />
    <path fill-rule="evenodd" d="M34 0h28v40H34zM42 8v24h12V8z" />
    <path d="M68 0h28v8H68zM68 0h8v24h-8zM68 16h28v8H68zM88 16h8v24h-8zM68 32h28v8H68z" />
    <path d="M102 0h28v8h-28zM112 0h8v40h-8z" />
    <path d="M136 0h8v40h-8zM136 0h28v8h-28zM156 0h8v24h-8zM136 16h28v8h-28zM146 24h9l9 16h-9z" />
    <path d="M170 0h8v40h-8zM190 0h8v40h-8zM170 0h28v8h-28zM170 20h28v8h-28z" />
  </g>
  <rect x="44" y="16" width="8" height="8" fill="var(--color-accent)" />
</svg>

<style>
  svg {
    display: block;
    height: auto;
  }
</style>
