import { Component, input } from '@angular/core';
import { AchievementId } from '../../../core/models/achievement.model';

@Component({
  selector: 'app-achievement-badge',
  standalone: true,
  host: { '[attr.data-medal]': 'badge()', '[class.locked]': '!earned()', 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 96 96" focusable="false">
      @switch (badge()) {
        @case ('first-session') {
          <path fill="#ffe5a7" d="M37 9Q48-3 59 9Q78 2 80 22Q100 30 88 48Q100 65 80 74Q78 94 59 87Q48 99 37 87Q17 94 16 74Q-3 65 8 48Q-3 30 16 22Q17 2 37 9"/>
          <path fill="#ef9200" d="m48 16 10 20 22 3-16 16 4 22-20-10-20 10 4-22-16-16 22-3z"/>
          <path fill="#b6520b" d="m48 16 10 20 22 3-32 10zM48 49l16 6 4 22-20-10zM16 39l32 10-16 6z"/>
          <path fill="#fff5d5" d="m71 11 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z"/>
        }
        @case ('ten-sessions') {
          <rect x="7" y="7" width="82" height="82" rx="26" fill="#c6dfff" transform="rotate(12 48 48)"/>
          <g transform="rotate(-36 48 48)" stroke-linecap="round">
            <path stroke="#124986" stroke-width="8" d="M12 48h72"/>
            <path stroke="#2272e4" stroke-width="12" d="M28 27v42m40-42v42"/>
            <path stroke="#123f85" stroke-width="8" d="M17 36v24m62-24v24"/>
          </g>
          <path fill="#fff" d="m31 12 3 10 10 3-10 3-3 10-3-10-10-3 10-3z"/>
        }
        @case ('twenty-five-days') {
          <circle cx="48" cy="48" r="44" fill="#b1edda"/>
          <circle cx="62" cy="29" r="12" fill="#ffb332"/>
          <path fill="#109878" d="M11 68 39 21 68 68Z"/>
          <path fill="#04565a" d="m36 74 25-35 24 32Q65 89 36 74"/>
          <path fill="white" d="M28 40 39 21 51 41 39 36Z"/>
          <path stroke="#00785c" stroke-width="5" stroke-linecap="round" fill="none" d="m16 72 22-2 25 7"/>
        }
        @case ('seven-day-streak') {
          <path fill="#ffdacb" d="M39 5Q48 1 57 5L84 21Q91 26 91 36V61Q91 70 82 76L57 91Q48 95 39 91L14 76Q5 70 5 61V36Q5 26 12 21Z"/>
          <path fill="#e24f2e" d="M43 14C46 35 21 38 21 57A27 25 0 0 0 75 57Q75 40 65 32 65 47 58 47 60 26 43 14Z"/>
          <path fill="#ffb136" d="M49 40C49 53 34 53 34 67A14 14 0 0 0 62 67Q62 55 49 40Z"/>
          <path fill="#fff4d2" d="M48 61Q33 78 48 81Q62 78 48 61Z"/>
        }
      }
    </svg>
  `,
  styleUrl: './achievement-badge.component.scss',
})
export class AchievementBadgeComponent {
  readonly badge = input.required<AchievementId>();
  readonly earned = input(true);
}
