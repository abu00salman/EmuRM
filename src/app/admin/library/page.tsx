import type { Metadata } from "next";
import { LibraryAdmin } from "@/components/curated/LibraryAdmin";
export const metadata: Metadata={title:"EmuRM Library Manager",robots:{index:false,follow:false}};
export default function Page(){return <main className="rm-container py-8"><h1 className="font-display mb-6 text-4xl font-extrabold">EmuRM Library Manager</h1><LibraryAdmin/></main>;}
