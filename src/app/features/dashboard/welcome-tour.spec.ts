import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { WelcomeTour } from './welcome-tour';

describe('First visit tour',()=>{
 const key='fittrack.tour.v1.demo', original=history.state;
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
   const tour=fixture.componentInstance;
   for(const [path] of tour.stops){
     const link=document.createElement('a');link.href='/'+path;
     Object.defineProperty(link,'offsetWidth',{value:64});
     link.onclick=e=>e.preventDefault();dock.append(link);
   }
   fixture.detectChanges();TestBed.tick();return tour;
 }
 it('leaves returning users alone',()=>expect(visit(false).box()).toBeNull());
 it('remembers skip',()=>{
   const tour=visit(true);expect(tour.box()).toBeTruthy();tour.finish();
   expect(visit(true).box()).toBeNull();
 });
 it('advances on each highlighted link and finishes at home',()=>{
   const tour=visit(true);
   tour.stops.forEach(([path],i)=>{
     expect(tour.step()).toBe(i);
     (dock.children[i] as HTMLElement).click();
     events.next(new NavigationEnd(i,'/'+path,'/'+path));
   });
   expect(tour.box()).toBeNull();expect(visit(true).box()).toBeNull();
 });
});
