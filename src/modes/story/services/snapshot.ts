/** Imagen de lo que se ve en `screen`, sin lo que lleve `data-no-snapshot`. */
export async function takeSnapshot(screen: HTMLElement): Promise<File> {
  // Solo se descarga al usarlo
  const { domToBlob } = await import('modern-screenshot');
  const blob = await domToBlob(screen, {
    width: screen.clientWidth,
    height: screen.clientHeight,
    scale: 2,
    filter: (node) => !(node instanceof HTMLElement && node.dataset.noSnapshot !== undefined),
    features: { restoreScrollPosition: true, copyScrollbar: false },
    // Las barras de desplazamiento saldrían pintadas en la imagen
    onCloneEachNode: (node) => {
      if (node instanceof HTMLElement && node.style.overflowY === 'auto') node.style.overflow = 'hidden';
    },
  });
  return new File([blob], 'captura.png', { type: 'image/png' });
}
