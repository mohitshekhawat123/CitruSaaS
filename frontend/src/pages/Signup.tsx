import AuthModal from "../components/AuthModal/AuthModal";
import { useNavigate } from "react-router-dom";

export default function SignupPage() {
    const navigate = useNavigate();
    return <AuthModal isOpen page initialMode="signup" onClose={() => navigate('/')} />;
}
