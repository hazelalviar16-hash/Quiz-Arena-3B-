'use client';
import {useLayoutEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import './navigation-icon.css';
export default function NavIconButton({label,onClick,exit=false,className='',inHeader=false}){const [target,setTarget]=useState(null);useLayoutEffect(()=>{if(inHeader)setTarget(document.getElementById('qa-page-back-slot'));else setTarget(null)},[inHeader]);const button=<button type="button" className={'qa-nav-icon '+className} title={label} aria-label={label} onClick={onClick}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{exit?<path d="M10 4H20V20H10M14 12H3M7 8l-4 4 4 4"/>:<path d="M20 12H4M11 5l-7 7 7 7"/>}</svg></button>;return inHeader?(target?createPortal(button,target):null):button}
