import { Component, input } from '@angular/core';

/** Scales with the setup viewport. The same artwork carries into the first visit. */
@Component({
  selector: 'ft-fitness-art',
  host: { 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 300 150" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path fill="var(--foam)" d="M37 67Q52 19 113 27L199 10Q264 4 269 81Q273 138 201 138L73 130Q17 129 37 67"/>
      <g class="ft-sparks" fill="var(--accent)">
        <path d="M52 22q3 14 16 16-13 3-16 16-2-13-16-16 14-2 16-16"/>
        <path d="M248 90q3 14 16 16-13 3-16 16-2-13-16-16 14-2 16-16" fill="#ffb535"/>
        <circle cx="78" cy="116" r="6" fill="#a88bf9"/><circle cx="229" cy="42" r="5"/>
      </g>
      <g class="ft-gear">
      @switch (stage()) {
        @case ('appearance') {
          <circle cx="122" cy="72" r="36" fill="#ffb936"/>
          <path stroke="#ffb936" stroke-width="8" d="M122 13v8m0 102v8M63 72h8m12-39 6 6m-6 66 6-6"/>
          <path fill="#2857be" d="M179 22a52 52 0 1 0 49 76q-66 10-49-76"/>
          <path fill="#adc8ff" d="M201 31q3 16 18 18-15 2-18 18-2-16-18-18 16-2 18-18"/>
        }
        @case ('age') {
          <rect x="95" y="33" width="110" height="96" rx="18" fill="#fff"/>
          <path d="M95 60V47Q95 31 113 31H187Q205 31 205 47V60" fill="#225fdb"/>
          <path d="M120 22v18m60-18v18" stroke="#132d69" stroke-width="9"/>
          <path d="M114 81h72m-72 26h72" stroke="#8ab4f8" stroke-dasharray="1 23" stroke-width="12"/>
          <circle cx="185" cy="106" r="23" fill="#ffb72b"/>
          <path d="M175 106l7 7 13-15" stroke="#3b2707" stroke-width="5"/>
        }
        @case ('body') {
          <rect x="92" y="24" width="119" height="108" rx="23" fill="#245cc6"/>
          <path fill="white" d="M108 47Q151 18 195 47L180 80Q151 62 123 80Z"/>
          <path stroke="#ff754d" stroke-width="5" d="M151 68l14-20"/>
          <path d="M83 96q36-12 75 4t65-4v22q-30 20-67 3t-73-4Z" fill="#ffd151"/>
          <path d="M93 95v10m14-11v6m14-6v10m14-8v6m14-3v10m14-6v6m14-2v10m14-10v6m14-8v10m13-15v6" stroke="#5d3814" stroke-width="3"/>
        }
        @case ('goal') {
          <circle cx="145" cy="79" r="59" fill="#2963db"/>
          <circle cx="145" cy="79" r="36" stroke="#fff" stroke-width="13"/>
          <circle cx="145" cy="79" r="13" fill="#fff"/>
          <path d="M145 79l59-58" stroke="#132d69" stroke-width="7"/>
          <path d="M187 39V19l18-16v18h20l-19 18Z" fill="#ffac29"/>
        }
        @case ('home') {
          <g transform="rotate(-90 150 75)" stroke-width="14">
            <circle cx="150" cy="75" r="55" pathLength="100" stroke="#f72563" stroke-dasharray="87 100"/>
            <circle cx="150" cy="75" r="37" pathLength="100" stroke="#73bf12" stroke-dasharray="72 100"/>
            <circle cx="150" cy="75" r="19" pathLength="100" stroke="#00b6d5" stroke-dasharray="64 100"/>
          </g>
        }
        @case ('run') {
          <path d="M75 116Q132 36 151 94T225 26" stroke="#fff" stroke-width="18"/>
          <path class="ft-route-line" d="M75 116Q132 36 151 94T225 26" stroke="#236cec" stroke-width="8" pathLength="1"/>
          <circle cx="75" cy="116" r="13" fill="#245cc6" stroke="#fff" stroke-width="5"/>
          <path d="M180 87q-49-62 0-68 49 6 0 68" fill="#fb704c"/>
          <circle cx="180" cy="44" r="10" fill="#fff"/>
        }
        @case ('apple') {
          <path fill="#5aab46" d="M147 87q-52-13-47-57 45 4 47 57M153 75q-10-49 42-58-5 47-42 58"/>
          <circle cx="147" cy="65" r="28" fill="#f35d3f"/><circle cx="186" cy="68" r="23" fill="#ffb52e"/>
          <path d="M84 71a66 66 0 0 0 132 0" fill="#245cc6"/>
          <path d="M82 71h136" stroke="#8ab4f8" stroke-width="10"/>
        }
        @case ('history') {
          <path d="M100 112V92m33 20V75m33 37V84m33 28V56" stroke="#2464d9" stroke-width="21"/>
          <path d="M95 64l36-27 36 12 41-29m-19-2 22-1-2 20" stroke="#f58b27" stroke-width="8"/>
        }
        @default {
          <g transform="rotate(-16 150 75)">
            <rect x="55" y="67" width="190" height="17" rx="8" fill="#719ff7"/>
            <rect x="99" y="68" width="100" height="6" rx="3" fill="#dbe9ff"/>
            <path d="M79 51v48m142-48v48" stroke="#153c92" stroke-width="25"/>
            <path d="M103 35v80m94-80v80" stroke="#235fdb" stroke-width="30"/>
            <path d="M107 33v35m94-35v35" stroke="#6099ff" stroke-width="7"/>
          </g>
        }
      }
      </g>
    </svg>
  `
})
export class FitnessArt {
  readonly stage = input.required<string>();
}
