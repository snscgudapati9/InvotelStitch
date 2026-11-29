import React from "react";
import ReactDOM from "react-dom/client";
import AuthPasswordRecovery from "./AuthPasswordRecovery";
import "../index.css";
import "../modern.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AuthPasswordRecovery
      redirectTo={`${window.location.origin}/auth-recovery.html?flow=recovery`}
      onBack={() => {
        window.location.assign("/");
      }}
    />
  </React.StrictMode>
);
