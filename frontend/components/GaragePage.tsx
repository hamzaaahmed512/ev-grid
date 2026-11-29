"use client";
import {useEffect,useRef,useState} from 'react';
import VehiclesView from './VehiclesView';
import {CheckCircle2,X} from 'lucide-react';
export default function GaragePage(){
 const [message,setMessage]=useState('');const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 return <div className="ui-garage"><h1 className="sr-only">My vehicles</h1><VehiclesView notify={value=>{setMessage(value);if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>setMessage(''),5000);}} onNavigateToAuth={()=>window.location.assign('/login')}/>{message&&<div className="toast" role="status"><CheckCircle2 size={18}/>{message}<button aria-label="Dismiss notification" onClick={()=>setMessage('')}><X size={17}/></button></div>}</div>;
}
