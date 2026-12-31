/** Native dialog transition anchored to the launcher, with interruptible reverse and reduced-motion support. */
export class CircularDialogMotion {
  private surface?: Animation;
  private readonly stepAnimations = new Set<Animation>();

  private mobileAssistant() {
    return this.dialog.matches('.training-dialog,.nutrition-screen') &&
      window.matchMedia('(max-width: 900px)').matches;
  }

  enterStep(container: HTMLElement, backward = false) {
    if (!this.dialog.open || this.closing || this.reduced() || !this.mobileAssistant()) return;
    this.cancelStep();
    const nodes = container.querySelectorAll<HTMLElement>(
      '.wizard-main h1,.assistant-question,.choice-stack > button,.assistant-options > button,' +
      '.equipment-grid,.weekday-picker,.duration-picker,.assistant-result,.plan-week'
    );
    const parts = nodes.length ? [...nodes] : [container];
    parts.forEach((element, index) => {
      const animation = element.animate([
        { opacity: 0, translate: (backward ? '-14px' : '14px') + ' 4px' },
        { opacity: 1, translate: '0 0' }
      ], { duration: 235, delay: Math.min(index, 5) * 18, fill: 'backwards', easing: 'cubic-bezier(.2,0,0,1)' });
      this.stepAnimations.add(animation);
      animation.onfinish = () => this.stepAnimations.delete(animation);
    });
  }

  private cancelStep() {
    this.stepAnimations.forEach(animation => animation.cancel());
    this.stepAnimations.clear();
  }

  private async slide(token: number, closing: boolean) {
    const current = getComputedStyle(this.dialog);
    const start = closing ? { opacity: current.opacity, transform: current.transform } :
      { opacity: 0, transform: 'translateY(22px) scale(.99)' };
    this.cancel();
    this.surface = this.dialog.animate([
      start, closing ? { opacity: 0, transform: 'translateY(14px) scale(.995)' } :
        { opacity: 1, transform: 'none' }
    ], { duration: closing ? 205 : 285, easing: closing ? 'cubic-bezier(.4,0,1,1)' : 'cubic-bezier(.2,0,0,1)', fill:'both' });
    try { await this.surface.finished; } catch { return; }
    if (token !== this.token) return;
    if (closing) {
      this.dialog.close();
      this.closing = false;
      this.launcher.focus({preventScroll:true});
    }
    this.cancel();
  }

  private content?: Animation;
  private token = 0;
  closing = false;
  constructor(
    private dialog: HTMLDialogElement,
    private launcher: HTMLButtonElement,
    private body: HTMLElement,
  ) {}
  private geometry() {
    const button = this.launcher.getBoundingClientRect();
    const panel = this.dialog.getBoundingClientRect();
    const style = getComputedStyle(this.launcher);
    const inset = [button.top - panel.top, panel.right - button.right, panel.bottom - button.bottom, button.left - panel.left];
    return {
      collapsed: `inset(${inset.map(value => value + 'px').join(' ')} round ${style.borderRadius})`,
      expanded: 'inset(0px 0px 0px 0px round 0px)',
      launcherColor: style.backgroundColor,
    };
  }
  private cancel() {
    this.cancelStep();
    this.surface?.cancel();
    this.content?.cancel();
    this.surface = undefined;
    this.content = undefined;
  }
  private reduced() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches || !this.dialog.animate;
  }
  async open(): Promise<void> {
    if (this.dialog.open) return;
    const token = ++this.token;
    this.cancel();
    this.closing = false;
    this.dialog.showModal();
    if (this.reduced()) return;
    if (this.mobileAssistant()) return this.slide(token, false);
    const g = this.geometry(),
      background = getComputedStyle(this.dialog).backgroundColor;
    this.surface = this.dialog.animate(
      [
        { clipPath: g.collapsed, backgroundColor: g.launcherColor },
        { backgroundColor: background, offset: 0.45 },
        { clipPath: g.expanded, backgroundColor: background },
      ],
      { duration: 430, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'both' },
    );
    this.content = this.body.animate(
      [
        { opacity: 0, transform: 'translateY(18px) scale(.985)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 280, delay: 75, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'both' },
    );
    void this.content.finished.catch(() => {});
    try {
      await this.surface.finished;
      if (token === this.token) this.cancel();
    } catch {
      /* Interrupted by close or navigation. */
    }
  }
  async close(): Promise<void> {
    if (!this.dialog.open || this.closing) return;
    this.closing = true;
    const token = ++this.token;
    if (!this.reduced() && this.mobileAssistant()) return this.slide(token, true);
    const g = this.geometry(),
      current = getComputedStyle(this.dialog);
    const clip = current.clipPath === 'none' ? g.expanded : current.clipPath,
      background = current.backgroundColor,
      opacity = getComputedStyle(this.body).opacity;
    this.cancel();
    if (!this.reduced()) {
      this.content = this.body.animate(
        [
          { opacity, transform: 'none' },
          { opacity: 0, transform: 'translateY(12px) scale(.985)' },
        ],
        { duration: 150, fill: 'both' },
      );
      void this.content.finished.catch(() => {});
      this.surface = this.dialog.animate(
        [
          { clipPath: clip, backgroundColor: background },
          { backgroundColor: background, offset: 0.55 },
          { clipPath: g.collapsed, backgroundColor: g.launcherColor },
        ],
        { duration: 360, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'both' },
      );
      try {
        await this.surface.finished;
      } catch {
        return;
      }
    }
    if (token !== this.token) return;
    this.dialog.close();
    this.cancel();
    this.closing = false;
    this.launcher.focus({ preventScroll: true });
  }
  destroy() {
    ++this.token;
    this.cancel();
    if (this.dialog.open) this.dialog.close();
  }
}
