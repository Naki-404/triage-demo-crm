/** Иконка есть только там, где несёт смысл: направление и закрытие.
 *  Состояния несёт цвет текста и точка в реестре, пункты меню — слова. */
import { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

function Svg({ children, className, ...rest }: P) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
    >
      {children}
    </svg>
  );
}

export const ArrowLeft = (p: P) => <Svg {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></Svg>;
export const Close = (p: P) => <Svg {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>;
