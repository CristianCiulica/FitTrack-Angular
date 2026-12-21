import { Component, input } from '@angular/core';
import { AchievementId } from '../../../core/models/achievement.model';

@Component({
  selector: 'app-achievement-badge',
  standalone: true,
  host: { '[attr.data-medal]': 'badge()', '[class.locked]': '!earned()', 'aria-hidden': 'true' },
  template: `
    <span class="coin">
      <svg viewBox="0 0 100 100" focusable="false">
        <circle class="ticks" cx="50" cy="50" r="44" pathLength="60" stroke-dasharray=".22 .78"/>
        <circle class="rim" cx="50" cy="50" r="40"/>
        @switch (badge()) {
          @case ('first-session') {
            <path d="M50 20 59 39 80 42 65 57 68 78 50 68 32 78 35 57 20 42 41 39Z"/>
            <path class="facet" d="M50 20V51L41 39ZM80 42 50 51 59 39ZM68 78 50 51 65 57ZM32 78 50 51V68ZM20 42 50 51 35 57Z"/>
          }
          @case ('ten-sessions') {
            <g transform="rotate(-35 50 50)">
              <rect x="17" y="46" width="66" height="8" rx="3"/>
              <path d="M23 36H30V64H23ZM33 30H43V70H33ZM57 30H67V70H57ZM70 36H77V64H70Z"/>
              <path class="facet" d="M23 54H30V64H23ZM33 48H43V70H33ZM57 44H67V70H57ZM70 43H77V64H70Z"/>
            </g>
          }
          @case ('twenty-five-days') {
            <path d="M17 67 40 30 52 49 62 35 83 67Z"/>
            <path class="facet" d="M40 30 47 67H64ZM62 35 68 67H83Z"/>
            <path class="snow" d="M40 30 30 46 39 43 44 47 48 43ZM62 35 55 45 63 43 70 48Z"/>
          }
          @case ('seven-day-streak') {
            <path d="M47 18C47 39 26 40 26 58A24 23 0 0 0 74 58Q74 45 66 37 66 48 59 49 63 32 47 18Z"/>
            <path class="facet" d="M51 46C52 56 39 59 39 70A11 11 0 0 0 61 69Q61 60 51 46Z"/>
          }
        }
      </svg>
    </span>
  `,
  styleUrl: './achievement-badge.component.scss',
})
export class AchievementBadgeComponent {
  readonly badge = input.required<AchievementId>();
  readonly earned = input(true);
}
