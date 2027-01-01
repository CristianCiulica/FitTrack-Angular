import { Component, DestroyRef, HostListener, afterNextRender, inject, signal } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/services/auth.service';

@Component({
 selector:'ft-welcome-tour',
 template:`
 @if (box(); as rect) {
   <div class="spot" [style.top.px]="rect.top" [style.left.px]="rect.left" [style.width.px]="rect.width" [style.height.px]="rect.height"></div>
   <button class="skip" (click)="finish()">Skip tour</button>
   <section role="status" [style.bottom.px]="rect.bottom">
   <small>FitTrack · {{step()+1}} / {{stops.length}}</small>
   <h2>{{stops[step()][1]}}</h2>
   {{stops[step()][2]}}
   </section>
 }`,
 styles:`
 :host{pointer-events:none;position:fixed;inset:0;z-index:2147483640;overflow:hidden}
 .spot,.skip,section{position:absolute;border-radius:22px}
 .spot{box-shadow:0 0 0 200vmax #030913b8;outline:2px solid #b1ceff}
 .skip{pointer-events:auto;top:max(env(safe-area-inset-top),16px);right:16px;background:#172440;color:white;padding:12px 18px;border:1.5px solid #b1ceff}
 section{left:16px;right:16px;background:#e4eeff;color:#10294b;padding:18px;font-size:15px;line-height:1.45}
 h2{color:inherit;margin:4px 0;font-size:21px}
 @media(prefers-reduced-motion:no-preference){.spot{animation:pulse 1.5s ease-in-out infinite}@keyframes pulse{50%{outline-offset:2px;outline-color:#fff}}}`
})
export class WelcomeTour {
 private auth=inject(AuthService);
 private router=inject(Router);
 private timer?:number;
 private observer?:ResizeObserver;
 private target?:HTMLElement;
 private pending=false;
 private frame=0;
 private active=false;
 step=signal(0);
 box=signal<{left:number;top:number;width:number;height:number;bottom:number}|null>(null);
 stops=[
 ['workouts','See your history','Tap History to review past workouts, runs and progress.'],
 ['start-workout','Choose a workout','Tap Workout to find a plan or start a single session.'],
 ['running','Record a run','Tap Run to explore GPS tracking and live pace.'],
 ['nutrition','Track your meals','Tap Nutrition to log food and check calories.'],
 ['dashboard','You’re ready!','Tap Home to see your daily goals and log water.']
 ];
 constructor(){
   inject(DestroyRef).onDestroy(()=>this.finish());
   this.router.events.pipe(takeUntilDestroyed()).subscribe(e=>{
     if(e instanceof NavigationEnd){
       if(!this.active){this.start();return}
       if(!this.pending || e.urlAfterRedirects.split('?')[0]!=='/'+this.stops[this.step()][0]){this.finish();return}
       this.pending=false;
       if(this.step()===this.stops.length-1){this.finish();return}
       this.step.update(i=>i+1);
       this.locate();
     }
   });
   afterNextRender(()=>this.start());
 }
 private start(){
   if(this.active||!history.state?.fitTrackWelcome||!this.auth.currentUserId||innerWidth>900)return;
   const key='fittrack.tour.v1.'+this.auth.currentUserId;
   history.replaceState({...history.state,fitTrackWelcome:false},'');
   try{if(localStorage.getItem(key))return;localStorage.setItem(key,'shown')}catch{}
   this.active=true;
   this.timer=window.setTimeout(()=>this.finish(),60000);
   document.addEventListener('click',this.guard,true);
   document.addEventListener('touchmove',this.block,{passive:false});
   this.locate();
 }
 private block=(e:Event)=>e.preventDefault();
 private guard=(e:MouseEvent)=>{
   if(!(e.target instanceof Element)||e.target.closest('ft-welcome-tour .skip'))return;
   if(!this.pending&&this.target?.contains(e.target)){this.pending=true;return}
   e.stopImmediatePropagation();e.preventDefault();
 };
 @HostListener('window:resize')
 locate(){
   if(!this.active)return;
   cancelAnimationFrame(this.frame);
   this.frame=requestAnimationFrame(()=>{
     const item=document.querySelector<HTMLElement>('.m-dock a[href="/'+this.stops[this.step()][0]+'"]');
     if(!item?.offsetWidth){this.finish();return}
     if(this.target!==item){
       this.target=item;
       this.observer?.disconnect();
       this.observer=new ResizeObserver(()=>this.locate());
       this.observer.observe(item);
       item.focus({preventScroll:true});
     }
     const {left,top,width,height}=item.getBoundingClientRect();
     this.box.set({left,top,width,height,bottom:innerHeight-top+18});
   });
 }
 @HostListener('document:keydown.escape')
 finish(){
   this.active=false;
   this.observer?.disconnect();
   clearTimeout(this.timer);
   cancelAnimationFrame(this.frame);
   document.removeEventListener('click',this.guard,true);
   document.removeEventListener('touchmove',this.block);
   this.box.set(null);
 }
}
