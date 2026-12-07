import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { CircularProgress, Typography, Box, Alert } from '@mui/material';
import { useAuthContext } from '../../../store/user/AuthContext';
import { authService } from '../../../services/user/auth.service';
import { saveTokenToLocalStorage } from '../../../services/user/util';

const OAuthRedirect = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuthTokenAndFetchUser } = useAuthContext();
  const hasProcessedRef = useRef(false);

  const [status, setStatus] = useState('loading');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (hasProcessedRef.current) {
      return;
    }
    hasProcessedRef.current = true;

    const handleOAuthRedirect = async () => {
      try {
        const params = new URLSearchParams(location.search);
        const code = params.get('code');
        const oauthError = params.get('error');

        // Scrub sensitive OAuth parameters from browser URL bar & history immediately
        if (location.search) {
          window.history.replaceState({}, document.title, location.pathname);
        }

        if (oauthError) {
          console.error("OAuth error from backend:", oauthError);
          setStatus('error');
          setErrorMessage(`Đăng nhập thất bại: ${oauthError}`);
          setTimeout(() => navigate('/'), 3000);
          return;
        }

        if (code) {
          setStatus('loading');

          try {
            const token = await authService.exchangeOAuthCode(code);
            if (!token) {
              throw new Error("OAuth2 exchange did not return an access token");
            }
            saveTokenToLocalStorage(token);

            let userData = null;
            if (setAuthTokenAndFetchUser && typeof setAuthTokenAndFetchUser === 'function') {
              userData = await setAuthTokenAndFetchUser(token);
            }

            setStatus('success');

            const role = userData?.role || (typeof userData?.role === 'object' ? userData.role.name : null);

            setTimeout(() => {
              if (role === 'ADMIN') {
                window.location.href = '/admin';
              } else {
                navigate('/');
              }
            }, 1000);
          } catch (error) {
            console.error("Error processing OAuth authentication:", error);
            setStatus('error');
            setErrorMessage('Có lỗi xảy ra khi xử lý thông tin đăng nhập.');
            setTimeout(() => navigate('/'), 3000);
          }
        } else {
          setStatus('error');
          setErrorMessage('Không tìm thấy thông tin xác thực.');
          setTimeout(() => navigate('/'), 3000);
        }
      } catch (error) {
        console.error("Unexpected error in handleOAuthRedirect:", error);
        setStatus('error');
        setErrorMessage('Có lỗi không mong muốn xảy ra.');
        setTimeout(() => navigate('/'), 3000);
      }
    };

    handleOAuthRedirect();
  }, [navigate, location.pathname, location.search, setAuthTokenAndFetchUser]);

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '80vh',
        padding: 3,
        backgroundColor: '#f5f5f5',
      }}
    >
      {status === 'loading' && (
        <>
          <CircularProgress size={60} thickness={4} color="primary" />
          <Typography variant="h6" sx={{ mt: 4, color: 'text.secondary' }}>
            Đang xác thực...
          </Typography>
          <Typography variant="body2" sx={{ mt: 1, color: 'text.disabled' }}>
            Vui lòng đợi trong giây lát
          </Typography>
        </>
      )}

      {status === 'success' && (
        <>
          <Alert
            severity="success"
            sx={{ width: '100%', maxWidth: 500, marginTop: 2 }}
          >
            Xác thực thành công! Đang chuyển hướng về trang chủ...
          </Alert>
        </>
      )}

      {status === 'error' && (
        <>
          <Alert
            severity="error"
            sx={{ width: '100%', maxWidth: 500, marginTop: 2 }}
          >
            {errorMessage || 'Đã có lỗi xảy ra.'} Đang chuyển hướng về trang chủ...
          </Alert>
        </>
      )}
    </Box>
  );
};

export default OAuthRedirect;