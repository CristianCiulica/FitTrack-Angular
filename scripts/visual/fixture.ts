// Test entry copied into a disposable workspace. Never part of the production bundle.
import 'zone.js';
import { installSelectionFeedback } from './app/core/utils/haptics';
import { preferPortrait } from './mobile/portrait';
import { bootstrapApplication } from '@angular/platform-browser';
import { signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { of } from 'rxjs';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { AuthService } from './app/core/services/auth.service';
import { ApiService } from './app/core/services/api.service';
import { localDateKey } from './app/core/utils/weight-progress';

const query = new URLSearchParams(location.search);
if(query.has('tour')) history.replaceState({fitTrackWelcome:true},'');
const palette = query.get('theme');
if (palette && ['light','dark','black','blue'].includes(palette)) localStorage.setItem('fittrack_theme', palette);
installSelectionFeedback();
localStorage.setItem('fittrack_effects', query.get('effect') === 'blur' ? 'blur' : 'glass');
const user = { uid: 'visual-test', email: 'alex@example.invalid', displayName: 'Alex Morgan' };
const profile = { ...user, heightCm: 180, weightKg: 78, age: 27, sex: 'male', units: 'metric',
  goal: 'maintain', goalRate: 0.5, weeklyWorkoutGoal: 4, moveGoal: 500, exerciseGoal: 30 };
const workouts = Array.from({ length: 35 }, (_, i) => ({
  id: 'demo' + i, userId: user.uid, kind: 'session', name: i === 0 ? 'Upper Body Hypertrophy · Chest, Shoulders and Triceps' : 'Strength',
  date: localDateKey(new Date(Date.now() - i * 86400000)), durationSeconds: 3820,
  exercises: [{ exerciseName: 'Dumbbell Bench Press', muscleGroup: 'Chest', sets: 3, reps: 12, weight: 28 }],
}));
const records = [{
  kind: 'entry', date: localDateKey(), id:'demo-food', meal:'breakfast', amount:250,
  food:{name:'Greek yogurt with berries',basis:'g',origin:'manual',values:{kcal:96,protein:7,carbs:8,fat:4}},
}];
// Vary the six previous days to exercise the weekly nutrition chart.
for (const [index, kcal] of [2160, 3150, 1780, 2200, 3150, 2040].entries()) {
  const prior = new Date();
  prior.setDate(prior.getDate() - index - 1);
  records.push({
    kind:'entry', date: localDateKey(prior), id:'sample-' + index, meal:'lunch', amount:100,
    food:{name:'Daily total',basis:'g',origin:'manual',values:{kcal,protein:110,carbs:230,fat:70}},
  });
}
const get = (path?: string) => path === '/me/measurements' ? of({entries:[
  {date:'2025-01-21',revision:1,cm:{waist:80.5,leftArm:31}},
  {date:'2025-01-01',revision:1,cm:{waist:81}},
]}) : of({ profile: location.pathname === '/onboarding' ? {displayName:'Alex'} : profile,
  workouts, entries: [], sessions: [], records, photoEnabled: true });
const guest = location.pathname.startsWith('/auth/');
appConfig.providers.push(
  { provide: Auth, useValue: { currentUser: guest ? null : user } },
  { provide: AuthService, useValue: { currentUser: signal(guest ? null : user), currentUserId: user.uid, isLoggedIn$: of(!guest) } },
  { provide: ApiService, useValue: { get, getOnce: (path: string) => path === '/nutrition/plate' ? of({remaining: 3,correctionAvailable:true}) : get(path), patch: get, post: (path: string, data: object) => path === '/workouts' ? of({workout:{...data,id:'sample-session'}}) : path === '/nutrition/plate'
    ? of({ items: [{name:'Chicken and rice', grams:360, kcal:133, protein:11.7, carbs:15.6, fat:2.8}], uncertainty:'Check portion size.' })
    : get(), put: (path: string, data: object) => path.startsWith('/me/measurements/')
    ? of({entry:{...data,date:path.split('/').pop(),revision:1}}) : get(), delete: get } },
);
bootstrapApplication(App, appConfig).catch(console.error);

preferPortrait();
