import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { vi } from 'vitest';
import { ThemeService } from '../../core/services/theme.service';
import { LiquidGlassDirective } from '../components/liquid-glass/liquid-glass.directive';
import { FitAction, FitSlider, FitTabBar } from './controls';

@Component({
  imports: [FitAction, FitSlider, FitTabBar, LiquidGlassDirective],
  template: `
    <div appLiquidGlass>
      <ft-action (activated)="clicks = clicks + 1">Save workout</ft-action>
      <ft-slider [value]="1" [max]="2" label="Pace" valueText="1" (changed)="pace = $event" />
      <ft-tab-bar />
    </div>
  `,
})
class TestControls {
  clicks = 0;
  pace = 1;
}

it('mounts interactive Android Glass controls without an optical filter or a lens canvas', async () => {
  const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android 15; wv Chrome/141');
  const navigateByUrl = vi.fn();
  const original = localStorage.getItem('fittrack_effects');
  TestBed.configureTestingModule({
    imports: [TestControls],
    providers: [{ provide: Router, useValue: { url: '/dashboard', navigateByUrl } }],
  });
  const appearance = TestBed.inject(ThemeService);
  const component = TestBed.createComponent(TestControls);
  try {
    appearance.setEffectStyle('glass');
    component.detectChanges();
    const host = component.nativeElement as HTMLElement;
    await vi.waitFor(() => expect(host.querySelectorAll('nav a')).toHaveLength(5));
    expect(document.documentElement.dataset['renderer']).toBe('lightweight');
    expect(host.querySelector('filter, canvas, .has-panel-lens, .lg-lens')).toBeNull();
    expect(host.querySelector('[aria-current="page"]')?.textContent).toContain('Home');
    const button = host.querySelector<HTMLButtonElement>('.ft-blur-button')!;
    expect(button.textContent).toContain('Save workout');
    button.click();
    expect(component.componentInstance.clicks).toBe(1);
    const slider = host.querySelector<HTMLInputElement>('input[type=range]')!;
    expect(slider.getAttribute('aria-label')).toBe('Pace');
    host.querySelector<HTMLAnchorElement>('a[data-path="/running"]')!.click();
    expect(navigateByUrl).toHaveBeenCalledWith('/running');
    appearance.setEffectStyle('blur');
    component.detectChanges();
    expect(appearance.useSimpleControls()).toBe(true);
    expect(document.documentElement.dataset['renderer']).toBe('default');
  } finally {
    component.destroy();
    agent.mockRestore();
    if (original === null) localStorage.removeItem('fittrack_effects');
    else localStorage.setItem('fittrack_effects', original);
  }
});
