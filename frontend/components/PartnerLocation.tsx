'use client';
import {useEffect,useRef,useState} from 'react';
import 'leaflet/dist/leaflet.css';
export default function PartnerLocation({latitude,longitude,onChange}:{latitude:string;longitude:string;onChange:(lat:string,lng:string)=>void}) {
  const node=useRef<HTMLDivElement>(null);const instance=useRef<import('leaflet').Map|null>(null);
  const marker=useRef<import('leaflet').Marker|null>(null);const callback=useRef(onChange);callback.current=onChange;
  const resize=useRef<ResizeObserver|null>(null);const [ready,setReady]=useState(false);const [error,setError]=useState('');
  useEffect(()=>{
    let alive=true;
    import('leaflet').then(L=>{
      if(!alive||!node.current)return;
      const map=L.map(node.current,{scrollWheelZoom:false}).setView([30.3753,69.3451],5);instance.current=map;
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(map);
      map.on('click',event=>callback.current(event.latlng.lat.toFixed(6),event.latlng.lng.toFixed(6)));
      // Leaflet measures its box once; redraw tiles whenever the box settles or resizes (otherwise grey gaps appear).
      const observer=new ResizeObserver(()=>map.invalidateSize());observer.observe(node.current);resize.current=observer;
      window.setTimeout(()=>map.invalidateSize(),150);
      setReady(true);
    }).catch(()=>setError('The map could not load. Enter coordinates manually.'));
    return()=>{alive=false;resize.current?.disconnect();resize.current=null;instance.current?.remove();instance.current=null;marker.current=null;};
  },[]);
  useEffect(()=>{
    if(!ready||!latitude||!longitude||!Number.isFinite(Number(latitude))||!Number.isFinite(Number(longitude)))return;
    if(Math.abs(Number(latitude))>90||Math.abs(Number(longitude))>180)return;
    let alive=true;
    import('leaflet').then(L=>{
      if(!alive||!instance.current)return;
      const position:[number,number]=[Number(latitude),Number(longitude)];
      if(!marker.current){
        marker.current=L.marker(position,{draggable:true,icon:L.divIcon({className:'partner-map-pin',html:'●',iconSize:[28,28]})}).addTo(instance.current);
        marker.current.on('dragend',()=>{const p=marker.current!.getLatLng();callback.current(p.lat.toFixed(6),p.lng.toFixed(6));});
      }else marker.current.setLatLng(position);
      instance.current.setView(position,Math.max(14,instance.current.getZoom()));
    });
    return()=>{alive=false;};
  },[latitude,longitude,ready]);
  return <><div ref={node} className="partner-location" aria-label="Click map to select charger location"/><p className="small-note">Click the map or drag the green marker. Keyboard users can type the latitude and longitude instead.</p>{error&&<p role="alert">{error}</p>}</>;
}
