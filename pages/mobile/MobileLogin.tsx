import React, { useState } from 'react';
import { api } from '../../services/apiProvider';
import './mobile.css';

export const MobileLogin = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        try {
            const { error } = await api.auth.signIn(email, password);
            if (error) {
                setError(error.message);
            } else {
                // Success - redirect is handled by App.tsx auth listener
            }
        } catch (err: any) {
            setError(err.message || 'An unexpected error occurred');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="mobile-app" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingBottom: '0' }}>

            <div style={{ textAlign: 'center', marginBottom: '40px', marginTop: '-60px' }}>
                <div style={{
                    width: '80px',
                    height: '80px',
                    background: 'var(--ios-blue)',
                    borderRadius: '20px',
                    margin: '0 auto 20px auto',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'white',
                    fontSize: '40px',
                    fontWeight: 'bold',
                    boxShadow: '0 10px 20px rgba(0,122,255, 0.3)'
                }}>
                    C
                </div>
                <h1 className="mobile-h1" style={{ padding: 0 }}>CemLab</h1>
                <p className="mobile-caption">Quality Control System</p>
            </div>

            <form onSubmit={handleLogin}>
                <div className="mobile-list-group">
                    <div className="mobile-list-item" style={{ padding: 0 }}>
                        <input
                            type="email"
                            className="mobile-input"
                            placeholder="Email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                            style={{ borderRadius: 0, margin: 0 }}
                        />
                    </div>
                    <div className="mobile-list-item" style={{ padding: 0 }}>
                        <input
                            type="password"
                            className="mobile-input"
                            placeholder="Password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            style={{ borderRadius: 0, margin: 0 }}
                        />
                    </div>
                </div>

                {error && (
                    <div style={{
                        margin: '0 16px 16px 16px',
                        padding: '12px',
                        background: 'rgba(255, 59, 48, 0.1)',
                        color: 'var(--ios-red)',
                        borderRadius: '10px',
                        fontSize: '13px',
                        textAlign: 'center'
                    }}>
                        {error}
                    </div>
                )}

                <button
                    type="submit"
                    className="mobile-btn-primary"
                    disabled={loading}
                    style={{ opacity: loading ? 0.7 : 1 }}
                >
                    {loading ? 'Signing In...' : 'Sign In'}
                </button>

                <button
                    type="button"
                    className="mobile-btn-text"
                    onClick={() => alert("Please contact IT support to reset your password.")}
                >
                    Forgot Password?
                </button>
            </form>
        </div>
    );
};
