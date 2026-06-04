import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import Layout from "@/components/Layout";
import Dashboard from "@/pages/Dashboard";
import Tasks from "@/pages/Tasks";
import Rules from "@/pages/Rules";
import Contacts from "@/pages/Contacts";
import Documents from "@/pages/Documents";
import Calendar from "@/pages/Calendar";
import Notifications from "@/pages/Notifications";
import Search from "@/pages/Search";
import Communications from "@/pages/Communications";

function App() {
  return (
    <BrowserRouter>
      <Toaster position="bottom-right" richColors closeButton />
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/aufgaben" element={<Tasks />} />
          <Route path="/regeln" element={<Rules />} />
          <Route path="/kontakte" element={<Contacts />} />
          <Route path="/dokumente" element={<Documents />} />
          <Route path="/kalender" element={<Calendar />} />
          <Route path="/benachrichtigungen" element={<Notifications />} />
          <Route path="/suche" element={<Search />} />
          <Route path="/kommunikation" element={<Communications />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
