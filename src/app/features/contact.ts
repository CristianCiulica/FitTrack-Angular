import { Component, signal } from '@angular/core';
import { AppMenuComponent } from '../shared/components/app-menu/app-menu.component';

@Component({
 selector:'ft-contact', imports:[AppMenuComponent],
 template:`
 <header><app-menu/>Contact Developer</header>
 <main>
 <section>
 <svg viewBox="0 0 240 110" aria-hidden="true">
 <circle cx="130" cy="55" r="52" fill="#aecbfa"/>
 <path d="M37 74Q23 19 113 37T215 27" fill="none" stroke="#174ea6" stroke-dasharray="4 5" stroke-width="2"/>
 <g><path fill="#185abc" d="M64 49L180 12 141 98 115 67 95 85 94 60Z"/><path fill="white" d="M94 60L180 12 115 67 95 85Z"/><path fill="#78a9ff" d="M95 85L115 67 108 64Z"/></g>
 <path fill="#ffb534" d="M51 12l5 11 11 5-11 5-5 11-5-11-11-5 11-5z"/><circle cx="195" cy="79" r="9" fill="#44b58b"/></svg>
 <h1>What’s on your mind?</h1><p>Share an idea or tell me what could work better in FitTrack.</p>
 </section>
 <nav>@for (item of ['Idea','Bug report','Other']; track item) {
 <button [attr.aria-pressed]="topic()===item" (click)="topic.set(item)">{{item}}</button>}</nav>
 <label for="note">Your message</label>
 <textarea id="note" #note maxlength="950" rows="6" placeholder="I’d love to see…" (input)="message.set(note.value)"></textarea>
 <small>{{message().length}} / 950</small>
 <button class="send" [disabled]="!message().trim()" (click)="compose()">Continue to email</button>
 <p>Review and send in your email app to<br>cristianciulica2024&#64;gmail.com</p>
 </main>`,
 styles:`
 :host{display:block;background:var(--page-canvas);height:100dvh;overflow:auto;color:var(--ink,inherit)}
 header,main{max-width:560px;margin:auto;padding:16px}
 header{display:flex;align-items:center;gap:14px;font-size:23px;background:var(--page-canvas);position:sticky;top:0;padding-top:max(12px,env(safe-area-inset-top));z-index:1}
 button{border:0;border-radius:32px;background:var(--surface,#e4edff);color:inherit;min-height:46px;padding:0 16px}
 header button,button[aria-pressed=true]{background:#d7e6ff;color:#073478}
 section{background:#e8f0fe;color:#13376d;border-radius:28px;padding:18px}
 svg{height:110px;width:100%} h1{font-size:25px;line-height:1.2;color:inherit;margin:8px 0}
 p{margin:6px 0;line-height:1.45}nav{display:flex;gap:6px;margin:20px 0}nav button{flex:1;padding:0 6px;background:color-mix(in srgb,currentColor 9%,transparent)}
 textarea{display:block;box-sizing:border-box;width:100%;margin-top:8px;border:1px solid #8794ab;border-radius:12px;padding:14px;font:inherit;font-size:16px;color:inherit;background:transparent}
 small{display:block;text-align:right;margin-top:8px;line-height:18px}.send{margin:16px 0 4px;background:#0b57d0;color:white;width:100%;height:54px}.send:disabled{opacity:.55}.send+p{text-align:center;font-size:14px;overflow-wrap:anywhere;padding-bottom:80px}
 @media(max-width:900px){
   :host{position:fixed;inset:0;display:flex;flex-direction:column;overflow:hidden;overscroll-behavior:none;height:100dvh}
   header,main{width:100%;margin:0 auto;box-sizing:border-box}
   header{flex:none;padding-bottom:8px}
   main{min-height:0;flex:1;display:flex;flex-direction:column;padding-top:8px;padding-bottom:max(12px,env(safe-area-inset-bottom))}
   section{padding:clamp(12px,2dvh,18px)}
   svg{display:block;height:clamp(54px,12dvh,110px)}
   nav{margin:clamp(10px,2dvh,20px) 0}
   textarea{min-height:0;flex:1;max-height:230px;resize:none;overflow-y:auto;overscroll-behavior:contain}
   .send{flex:none;margin-top:10px}
   .send+p{padding:0;margin-bottom:0}
 }
 @media(max-width:900px) and (max-height:740px){
   svg{display:none} h1{font-size:21px;margin:0} section p{font-size:14px;margin-bottom:0}
   .send{height:46px;margin:6px 0 0}
 }
 @media(max-width:900px) and (max-height:610px){
   section{display:none} header{padding-block:6px} nav{margin:0 0 8px}
 }
 @media(max-width:900px) and (max-height:450px){
   nav,.send+p{display:none}
 }
 @media(prefers-reduced-motion:no-preference){g{animation:fly .55s ease-out}@keyframes fly{from{transform:translate(-46px,20px);opacity:0}}}`
})
export class Contact {
 topic=signal('Idea'); message=signal('');
 compose(){window.location.href='mailto:cristianciulica2024@gmail.com?subject='+encodeURIComponent('FitTrack · '+this.topic())+'&body='+encodeURIComponent(this.message().trim())}
}
