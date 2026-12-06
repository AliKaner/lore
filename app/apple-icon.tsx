import { ImageResponse } from "next/og";

// The home-screen icon on iPhone and iPad: the owl's head on amber. iOS
// rounds the corners itself, so this is a full-bleed square.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const BODY = "M100 32 C140 32 158 58 157 90 C166 126 162 168 140 192 Q100 212 60 192 C38 168 34 126 43 90 C42 58 60 32 100 32 Z";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <svg width="180" height="180" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <rect width="64" height="64" fill="#e3af64" />
        <g transform="translate(2 8) scale(0.4167) translate(-28 -26)">
          <clipPath id="b">
            <path d={BODY} />
          </clipPath>
          <path fill="#26428b" d={BODY} />
          <path
            fill="#f4f6fb"
            d="M100 80 C88 63 57 61 47.5 81 C40 101 58 125 100 143 C142 125 160 101 152.5 81 C143 61 112 63 100 80 Z"
          />
          <g clipPath="url(#b)">
            <ellipse cx="100" cy="186" rx="33" ry="32" fill="#f4f6fb" />
          </g>
          <g transform="translate(49.16 76.22) scale(.82)">
            <circle cx="29" cy="29" r="24.7" fill="#f4f6fb" stroke="#e3af64" strokeWidth="8.4" />
            <circle cx="95" cy="29" r="24.7" fill="#f4f6fb" stroke="#e3af64" strokeWidth="8.4" />
            <path d="M52.6 24 Q62 15.5 71.4 24" fill="none" stroke="#e3af64" strokeWidth="6.4" strokeLinecap="round" />
            <circle cx="31" cy="31" r="11" fill="#14214a" />
            <circle cx="93" cy="31" r="11" fill="#14214a" />
            <circle cx="34.8" cy="27.2" r="3.6" fill="#fff" />
            <circle cx="96.8" cy="27.2" r="3.6" fill="#fff" />
          </g>
          <path d="M95 121 Q100 119.4 105 121 L101.2 130.5 Q100 132.6 98.8 130.5 Z" fill="#e3af64" />
        </g>
      </svg>
    ),
    { ...size },
  );
}
