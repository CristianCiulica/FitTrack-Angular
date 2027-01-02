import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { WelcomeTour } from './welcome-tour';

describe('First visit tour',()=>{
 const key='fittrack.tour.v1.demo', original=history.state;
 let destroy: () => void;
 const events=new Subject<NavigationEnd>();
 const dock=document.createElement('nav');
 beforeEach(()=>{
   vi.stubGlobal('innerWidth',390);
   vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}});
   vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{fn(0);return 1});
   dock.className='m-dock';
   document.body.append(dock);
   TestBed.configureTestingModule({providers:[
     {provide:AuthService,useValue:{currentUserId:'demo'}},{provide:Router,useValue:{events}}
   ]});
 });
 afterEach(()=>{
   TestBed.resetTestingModule();vi.unstubAllGlobals();dock.remove();dock.replaceChildren();
   history.replaceState(original,'');localStorage.removeItem(key);
 });
 function visit(welcome:boolean){
   history.replaceState({fitTrackWelcome:welcome},'');
   const fixture=TestBed.createComponent(WelcomeTour);
   destroy = () => { fixture.destroy(); dock.replaceChildren(); };
   const tour=fixture.componentInstance;
   for(const [path] of tour.stops.slice(0,-1)){
     const link=document.createElement('a');link.href='/'+path;
     Object.defineProperty(link,'offsetWidth',{value:64});
     link.getBoundingClientRect=()=>new DOMRect(dock.children.length*78,700,78,70);
     link.onclick=e=>e.preventDefault();dock.append(link);
   }
   fixture.detectChanges();TestBed.tick();return tour;
 }
 it('leaves returning users alone',()=>expect(visit(false).box()).toBeNull());
 it('resumes only the last confirmed step after restart without the welcome state',()=>{
   const tour=visit(true);
   tour.advance();
   (dock.children[1] as HTMLElement).click();
   events.next(new NavigationEnd(1,'/workouts','/workouts'));
   destroy();
   expect(localStorage.getItem(key)).toBe('2');
   const resumed=visit(false);
   expect(resumed.step()).toBe(2);
   expect(resumed.box()).toBeTruthy();
   resumed.finish();
   expect(visit(false).box()).toBeNull();
 });
 it('remembers skip',()=>{
   const tour=visit(true);expect(tour.box()).toBeTruthy();tour.finish();
   expect(visit(true).box()).toBeNull();
 });
 it('advances on each highlighted link and finishes at home',()=>{
   const tour=visit(true);
   expect(tour.stops[tour.step()][0]).toBe('dashboard');
   expect(tour.box()?.left).toBeGreaterThanOrEqual(6);
   tour.advance();
   tour.stops.forEach(([path],i)=>{
     if(i===0)return;
     expect(tour.step()).toBe(i);
     (dock.children[i%5] as HTMLElement).click();
     events.next(new NavigationEnd(i,'/'+path,'/'+path));
   });
   expect(tour.box()).toBeNull();expect(visit(true).box()).toBeNull();
 });
});
