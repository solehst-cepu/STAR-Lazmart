import React from 'react';

interface StarLogoProps {
  customLogoUrl?: string;
  size?: number;
  className?: string;
}

export const StarLogo: React.FC<StarLogoProps> = ({ customLogoUrl, size = 36, className = '' }) => {
  if (customLogoUrl) {
    return (
      <img
        src={customLogoUrl}
        alt="Logo STAR Lazuardi"
        referrerPolicy="no-referrer"
        style={{ width: size, height: size }}
        className={`rounded-lg object-contain shrink-0 ${className}`}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-label="Logo STAR"
    >
      <rect width="40" height="40" rx="10" fill="#142B4A" />
      <path
        d="M8 25.5C8 23.8431 9.34315 22.5 11 22.5H27.2C28.5 22.5 29.7 23.2 30.3 24.3L31.7 26.8C31.9 27.1 32 27.5 32 27.9V29C32 29.8284 31.3284 30.5 30.5 30.5H28.8C28.4 31.6 27.3 32.4 26 32.4C24.7 32.4 23.6 31.6 23.2 30.5H15.8C15.4 31.6 14.3 32.4 13 32.4C11.7 32.4 10.6 31.6 10.2 30.5H9.5C8.67157 30.5 8 29.8284 8 29V25.5Z"
        fill="#1755CE"
      />
      <path
        d="M12.5 22.5L14.3 18.2C14.7 17.3 15.6 16.7 16.6 16.7H23.5C24.5 16.7 25.4 17.3 25.8 18.2L27.5 22.5H12.5Z"
        fill="#FFFFFF"
        fillOpacity="0.92"
      />
      <circle cx="13" cy="29.8" r="2.1" fill="#E7BE55" />
      <circle cx="26" cy="29.8" r="2.1" fill="#E7BE55" />
      <path
        d="M20 5.5L21.75 9.9L26.5 10.25L22.85 13.3L24 17.9L20 15.35L16 17.9L17.15 13.3L13.5 10.25L18.25 9.9L20 5.5Z"
        fill="#E7BE55"
      />
    </svg>
  );
};
