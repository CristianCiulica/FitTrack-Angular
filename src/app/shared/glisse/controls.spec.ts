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

it('mounts interactive Android Glass controls using Glisse with lightweight background panels', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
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
    await vi.waitFor(() => expect(host.querySelectorAll('.lg-tab-bar a')).toHaveLength(5));
    expect(document.documentElement.dataset['renderer']).toBe('lightweight');
    expect(host.querySelector('.has-panel-lens')).toBeNull();
    expect(host.querySelector('[aria-current="page"]')?.textContent).toContain('Home');
    const glass = host.querySelector('ft-tab-bar .lg-tab-bar-glass');
    expect(glass).toBeTruthy();
    document.dispatchEvent(new Event('scroll'));
    expect(host.querySelector('ft-tab-bar[data-scrolling] .lg-tab-bar-glass')).toBe(glass);
    document.dispatchEvent(new Event('scrollend'));
    expect(host.querySelector('ft-tab-bar[data-scrolling]')).toBeNull();
    expect(host.querySelector('ft-tab-bar .lg-tab-bar-glass')).toBe(glass);
    const button = host.querySelector<HTMLButtonElement>('.lg-button.lg-glass')!;
    expect(button.textContent).toContain('Save workout');
    button.click();
    expect(component.componentInstance.clicks).toBe(1);
    const slider = host.querySelector<HTMLInputElement>('input[type=range]')!;
    expect(slider.getAttribute('aria-label')).toBe('Pace');
    host.querySelector<HTMLAnchorElement>('a[href$="/running"]')!.click();
    expect(navigateByUrl).toHaveBeenCalledWith('/running');
    appearance.setEffectStyle('blur');
    component.detectChanges();
    // Each control owns a React root and may finish rendering in a different frame.
    await vi.waitFor(() => {
      expect(host.querySelector('.ft-blur-button')).toBeTruthy();
      expect(host.querySelector('.ft-blur-tabs')).toBeTruthy();
      expect(host.querySelector('.lg-tab-bar-glass')).toBeNull();
    });
    expect(appearance.useSimpleControls()).toBe(true);
    expect(document.documentElement.dataset['renderer']).toBe('default');
  } finally {
    component.destroy();
    canvas.mockRestore();
    agent.mockRestore();
    vi.unstubAllGlobals();
    if (original === null) localStorage.removeItem('fittrack_effects');
    else localStorage.setItem('fittrack_effects', original);
  }
});
