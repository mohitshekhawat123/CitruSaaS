import AuthModal from "../components/AuthModal/AuthModal";
import { useNavigate } from "react-router-dom";

export default function LoginPage() {
    const navigate = useNavigate();
    return <AuthModal isOpen page initialMode="login" onClose={() => navigate('/')} />;
}
