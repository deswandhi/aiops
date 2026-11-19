import React from 'react';

export type StatCardColor = 'default' | 'teal' | 'yellow' | 'magenta' | 'green' | 'amber' | 'red';

interface StatCardProps {
  label: string;
  value: string | number;
  subText: string;
  color?: StatCardColor;
}

export default function StatCard({ label, value, subText, color = 'default' }: StatCardProps) {
  const getColorClass = () => {
    switch (color) {
      case 'teal':
      case 'green':
        return 'text-indosat-teal';
      case 'magenta':
      case 'red':
        return 'text-indosat-magenta';
      case 'yellow':
      case 'amber':
        return 'text-status-warning';
      case 'default':
      default:
        return 'text-text-primary';
    }
  };

  return (
    <div className="glass-panel min-h-[148px] p-6 hover:border-border-medium hover:shadow-md transition-all duration-150 flex flex-col justify-between select-none">
      <div>
        <div className="text-[11px] font-extrabold text-text-secondary tracking-wider uppercase mb-3">
          {label}
        </div>
        <div className={`font-sans text-4xl font-extrabold tracking-tight leading-none ${getColorClass()}`}>
          {value}
        </div>
      </div>
      <div className="text-xs font-semibold text-text-tertiary mt-2">
        {subText}
      </div>
    </div>
  );
}
