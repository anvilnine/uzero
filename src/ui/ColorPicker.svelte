<script lang="ts">
  import { isCustomColor, isPresetColor } from '../lib/labels';
  import type { CustomColor, LabelColor } from '../lib/types';
  import Icon from './Icon.svelte';

  let {
    value,
    label,
    showLabel = false,
    onchange,
  }: {
    value: LabelColor;
    label: string;
    showLabel?: boolean;
    onchange: (color: CustomColor) => void;
  } = $props();

  let input: HTMLInputElement;
  const custom = $derived(isCustomColor(value) ? value : undefined);

  $effect(() => {
    if (custom) input.value = custom;
    else if (isPresetColor(value)) {
      const preset = getComputedStyle(input).getPropertyValue(`--tone-${value}`).trim();
      if (isCustomColor(preset)) input.value = preset;
    }
  });

  function commit(e: Event) {
    const color = (e.currentTarget as HTMLInputElement).value;
    if (isCustomColor(color) && color !== custom) onchange(color);
  }
</script>

<label class="picker" title={label}>
  <span class="well" style:--color={custom} aria-hidden="true">
    {#if !custom}<Icon name="plus" size={16} />{/if}
  </span>
  {#if showLabel}{label}{/if}
  <input bind:this={input} type="color" aria-label={label} onchange={commit} />
</label>

<style>
  .picker {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    width: fit-content;
    cursor: pointer;
  }
  .well {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 1px solid var(--outline);
    border-radius: var(--r-sm);
    background: var(--color, var(--surface));
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .picker:has(input:focus-visible) .well {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
</style>
