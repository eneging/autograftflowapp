import { useState, type ReactNode } from "react";
import type { SimboloCachuelo as Simbolo } from "../../../shared/marca";
import "./marca.css";

/*
 * Logo de Cachuelo. El nombre va siempre igual, en minúsculas: está dibujado a partir de la letra Fredoka (600), así
 * no hace falta cargar la fuente. El símbolo cambia con la ocasión (marca.json): «conexion» en lo general, «pin» al
 * buscar cerca y «trato» al conversar y acordar. Va sobre un cuadro verde noche que desaparece en el tema oscuro.
 * Los colores están en marca.css.
 */

/** «cachuelo» en Fredoka 600 con espaciado de −0,01 em, en unidades de la letra (1000 por em; ver el viewBox). */
const PALABRA = "M288 882Q244 882 199 866Q153 849 115 817Q76 784 53 737Q30 689 30 627Q30 565 53 518Q76 471 114 439Q152 407 198 391Q243 374 286 374Q323 374 353 383Q382 391 403 403Q423 415 432 424Q449 437 462 450Q475 463 474 484Q473 495 467 507Q461 518 452 530Q422 572 392 568Q377 565 365 558Q352 551 341 544Q329 536 316 531Q303 526 286 526Q257 526 234 539Q211 552 198 575Q184 598 184 628Q184 657 198 680Q211 703 234 717Q256 730 284 730Q301 730 314 726Q326 722 335 717Q344 711 349 708Q361 700 372 694Q383 687 395 687Q409 687 424 698Q439 708 457 731Q473 752 476 770Q478 788 467 804Q456 820 433 835Q425 842 405 853Q384 864 355 873Q325 882 288 882M944 877Q907 877 890 864Q872 851 872 832L882 815Q876 825 859 840Q842 854 815 866Q788 877 748 877Q702 877 661 857Q619 837 587 802Q555 766 537 721Q518 676 518 626Q518 577 537 533Q555 488 588 454Q620 419 661 399Q702 379 748 379Q785 379 811 390Q837 400 855 414Q872 428 881 441L873 427Q872 403 890 391Q907 378 945 378Q981 378 997 389Q1012 400 1016 418Q1019 436 1019 456L1019 801Q1019 820 1016 838Q1012 856 997 867Q981 877 944 877M770 728Q796 728 818 715Q839 701 852 678Q864 655 864 627Q864 598 851 576Q838 553 816 540Q794 526 768 526Q739 526 717 540Q694 554 681 577Q667 600 667 629Q667 656 681 679Q694 701 718 715Q741 728 770 728M1336 882Q1292 882 1247 866Q1201 849 1163 817Q1124 784 1101 737Q1078 689 1078 627Q1078 565 1101 518Q1124 471 1162 439Q1200 407 1246 391Q1291 374 1334 374Q1371 374 1401 383Q1430 391 1451 403Q1471 415 1480 424Q1497 437 1510 450Q1523 463 1522 484Q1521 495 1515 507Q1509 518 1500 530Q1470 572 1440 568Q1425 565 1413 558Q1400 551 1389 544Q1377 536 1364 531Q1351 526 1334 526Q1305 526 1282 539Q1259 552 1246 575Q1232 598 1232 628Q1232 657 1246 680Q1259 703 1282 717Q1304 730 1332 730Q1349 730 1362 726Q1374 722 1383 717Q1392 711 1397 708Q1409 700 1420 694Q1431 687 1443 687Q1457 687 1472 698Q1487 708 1505 731Q1521 752 1524 770Q1526 788 1515 804Q1504 820 1481 835Q1473 842 1453 853Q1432 864 1403 873Q1373 882 1336 882M1655 878Q1619 878 1603 868Q1587 857 1584 840Q1580 822 1580 802L1580 226Q1580 206 1584 189Q1588 172 1604 162Q1620 151 1656 151Q1693 151 1709 162Q1724 173 1728 190Q1731 207 1731 227L1731 431Q1749 412 1778 395Q1806 378 1845 378Q1907 378 1957 410Q2006 441 2036 496Q2065 551 2065 622L2065 803Q2065 823 2061 840Q2057 857 2042 868Q2027 878 1989 878Q1954 878 1938 868Q1921 857 1918 840Q1914 822 1914 802L1914 621Q1914 592 1904 572Q1894 551 1875 539Q1855 527 1827 527Q1790 527 1763 550Q1735 572 1731 604L1731 803Q1731 823 1727 840Q1723 857 1708 868Q1692 878 1655 878M2343 877Q2297 877 2257 859Q2216 841 2186 809Q2156 776 2140 732Q2123 687 2123 634L2123 453Q2123 433 2127 416Q2131 399 2147 388Q2162 377 2199 377Q2236 377 2252 388Q2267 399 2271 417Q2274 434 2274 454L2274 634Q2274 663 2285 685Q2295 706 2316 717Q2336 728 2364 728Q2393 728 2414 717Q2434 705 2446 684Q2457 663 2457 634L2457 452Q2457 432 2461 415Q2465 398 2481 388Q2496 377 2533 377Q2570 377 2586 388Q2601 399 2605 417Q2608 434 2608 453L2608 805Q2608 824 2605 841Q2601 857 2585 867Q2569 877 2533 877Q2506 877 2491 871Q2476 865 2469 856Q2462 847 2461 837Q2459 829 2459 823Q2459 823 2459 823Q2449 834 2433 847Q2416 859 2394 868Q2372 877 2343 877M2926 887Q2856 887 2806 864Q2755 841 2723 804Q2691 766 2676 720Q2660 674 2660 628Q2660 553 2694 495Q2728 437 2788 404Q2848 370 2926 370Q2984 370 3027 389Q3069 407 3097 437Q3124 466 3138 500Q3151 534 3151 565Q3151 620 3125 647Q3098 673 3057 673L2819 673Q2821 699 2838 717Q2854 735 2879 745Q2904 755 2932 755Q2956 755 2974 753Q2992 750 3005 746Q3018 741 3029 737Q3040 732 3049 729Q3057 726 3065 725Q3080 724 3093 734Q3105 743 3115 762Q3122 773 3125 783Q3127 793 3127 803Q3127 827 3103 846Q3078 865 3034 876Q2989 887 2926 887M2819 591L2977 591Q2993 591 3001 586Q3008 580 3008 564Q3008 546 2997 533Q2986 519 2968 512Q2949 504 2925 504Q2894 504 2870 516Q2846 528 2833 548Q2819 568 2819 591M3397 878Q3356 878 3325 874Q3293 869 3271 857Q3248 845 3234 824Q3220 803 3214 770Q3207 736 3207 687L3207 225Q3207 205 3211 188Q3214 171 3230 160Q3246 149 3282 149Q3318 149 3334 160Q3349 171 3353 188Q3357 205 3357 225L3357 680Q3357 696 3359 707Q3360 717 3365 723Q3369 729 3377 731Q3385 733 3398 733Q3410 733 3423 736Q3435 739 3444 754Q3453 769 3453 804Q3453 840 3444 856Q3435 872 3423 875Q3410 878 3397 878M3736 886Q3689 886 3643 868Q3596 849 3558 815Q3520 781 3498 734Q3476 686 3476 628Q3476 574 3496 528Q3516 481 3552 445Q3588 409 3635 389Q3681 368 3734 368Q3806 368 3865 403Q3923 437 3958 496Q3993 555 3993 627Q3993 688 3971 736Q3948 783 3911 817Q3873 851 3828 869Q3782 886 3736 886M3734 735Q3758 735 3783 723Q3808 711 3825 687Q3842 663 3842 626Q3842 594 3828 570Q3814 546 3790 533Q3765 519 3733 519Q3703 519 3680 533Q3656 547 3642 572Q3627 596 3627 627Q3627 663 3644 688Q3660 712 3685 724Q3710 735 3734 735";
/** Caja de la tinta de PALABRA: de la «c» a la «o» y de lo alto de la «h» a lo más bajo de las letras redondas. */
const CAJA = { x: 30, y: 149, ancho: 3963, alto: 738 };

const FIGURAS: Record<Simbolo, ReactNode> = {
  conexion: <>
    <path className="cchTrazoLima" d="M45.31 43.31A16 16 0 0 1 19.06 37.73" strokeWidth="9" />
    <path className="cchTrazoNaranja" d="M19.06 26.27A16 16 0 0 1 45.31 20.69" strokeWidth="9" />
  </>,
  pin: <>
    <path className="cchFiguraLima" d="M32 54C25.4 46.4 17 37.9 17 26a15 15 0 0 1 30 0c0 11.9-8.4 20.4-15 28z" />
    <path className="cchTrazoNoche" d="M36.95 30.95A7 7 0 1 1 36.95 21.05" strokeWidth="4.6" />
  </>,
  trato: <>
    <rect className="cchFiguraLima" x="12" y="13" width="40" height="32" rx="12" />
    <path className="cchFiguraLima" d="M20 40L14 54L31 44Z" />
    <path className="cchTrazoNoche" d="M23.5 29.5L29.5 35.5L41 24" strokeWidth="5.5" />
  </>,
};

/** El símbolo solo. Con «titulo» se anuncia como imagen; sin él, es decorativo. */
export function SimboloCachuelo({ simbolo = "conexion", tam = 28, titulo, className = "" }: {
  simbolo?: Simbolo; tam?: number; titulo?: string; className?: string;
}) {
  return (
    <svg className={`cchSimbolo ${className}`} viewBox="0 0 64 64" width={tam} height={tam}
      {...(titulo ? { role: "img", "aria-label": titulo } : { "aria-hidden": true })}>
      <rect className="cchCuadro" width="64" height="64" rx="16" />
      {FIGURAS[simbolo]}
    </svg>
  );
}

/** El nombre solo; «alto» es el de la tinta (de lo alto de la «h» a lo más bajo de la «o»). */
export function PalabraCachuelo({ alto = 16 }: { alto?: number }) {
  return (
    <svg className="cchPalabra" viewBox={`${CAJA.x} ${CAJA.y} ${CAJA.ancho} ${CAJA.alto}`} height={alto}
      width={Math.round((alto * CAJA.ancho) / CAJA.alto * 10) / 10} aria-hidden>
      <path d={PALABRA} />
    </svg>
  );
}

/**
 * Símbolo y nombre juntos. «tam» es el alto del símbolo; el nombre y el espacio entre ambos se ajustan a él con las
 * proporciones del tablero de la marca. Cuando el símbolo cambia (al pasar de Explorar a Mensajes, por ejemplo), el
 * nuevo entra con un pequeño giro; con «entrar», todo el logo aparece y el nombre se descubre de izquierda a derecha.
 */
export function LogoCachuelo({ simbolo = "conexion", tam = 28, entrar = false }: { simbolo?: Simbolo; tam?: number; entrar?: boolean }) {
  return (
    <span className={`cchLogo ${entrar ? "cchLogoEntra" : ""}`} style={{ gap: Math.round(4 + tam * 0.15) }}>
      <SimboloCambiante simbolo={simbolo} tam={tam} />
      <PalabraCachuelo alto={Math.round((2.5 + tam * 0.47) * 10) / 10} />
    </span>
  );
}

/** El símbolo de la ocasión: al cambiar (no al aparecer), el nuevo entra con un pequeño giro. */
export function SimboloCambiante({ simbolo, tam = 28 }: { simbolo: Simbolo; tam?: number }) {
  const vuelta = usarVueltaAlCambiar(simbolo);
  return <SimboloCachuelo key={vuelta} simbolo={simbolo} tam={tam} className={vuelta ? "cchCambia" : ""} />;
}

/** Cuenta los cambios de «valor» (0 al montar): como key, vuelve a montar el símbolo y repite su animación de entrada. */
function usarVueltaAlCambiar<T>(valor: T) {
  const [previo, setPrevio] = useState(valor);
  const [vuelta, setVuelta] = useState(0);
  if (previo !== valor) { setPrevio(valor); setVuelta(vuelta + 1); }
  return vuelta;
}
