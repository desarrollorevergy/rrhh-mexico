import logoColor from '../assets/revergy-logo.png'
import logoWhite from '../assets/8-revergy_horizontal-blanco.png'

/*
 * El archivo oficial en blanco trae mucho margen transparente alrededor (lienzo de 3555 × 1635 px).
 * Se recorta con el viewBox a la zona del logotipo, medida sobre el archivo: x 541–3013, y 541–1093.
 * Si se cambia el archivo, hay que volver a medirla.
 */
const WHITE_CANVAS = { width: 3555, height: 1635 }
const WHITE_CROP = '541 541 2473 553'

/**
 * Logotipo horizontal de Revergy para la cabecera: en color en modo claro y la versión oficial en
 * blanco en modo oscuro (el texto gris del de color no se lee sobre fondo oscuro).
 */
export function BrandLogo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  // md: cabecera. lg: pantallas sin carcasa, como la elección de sede.
  const box = size === 'lg' ? 'h-[40px] w-[176px]' : 'h-[25px] w-[110px]'
  return (
    <>
      <img src={logoColor} alt="Revergy" className={`${box} object-contain in-data-[theme=dark]:hidden`} />
      <svg role="img" aria-label="Revergy" viewBox={WHITE_CROP} className={`hidden ${box} in-data-[theme=dark]:block`}>
        <image href={logoWhite} width={WHITE_CANVAS.width} height={WHITE_CANVAS.height} />
      </svg>
    </>
  )
}
