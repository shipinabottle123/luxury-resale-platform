# OAuth Setup Guide

## Google OAuth Configuration

### Step 1: Create a Google Cloud Project
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the Google+ API for your project

### Step 2: Create OAuth 2.0 Credentials
1. Navigate to "APIs & Services" > "Credentials"
2. Click "Create Credentials" > "OAuth Client ID"
3. Configure the OAuth consent screen if prompted:
   - Application name: Luxury Resale Platform
   - User support email: your-email@example.com
   - Authorized domains: localhost (for development)
   - Developer contact: your-email@example.com

### Step 3: Configure OAuth Client
1. Application type: Web application
2. Name: Luxury Resale Web Client
3. Authorized JavaScript origins:
   - http://localhost:3000 (frontend)
   - http://localhost:3001 (backend)
4. Authorized redirect URIs:
   - http://localhost:3001/auth/oauth/google/callback
   - For production: https://yourdomain.com/auth/oauth/google/callback

### Step 4: Save Credentials
1. Copy the Client ID and Client Secret
2. Add them to your `.env` file:
```env
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_CALLBACK_URL=http://localhost:3001/auth/oauth/google/callback
```

### Step 5: Test the Integration
1. Start the auth service: `npm run dev:auth`
2. Navigate to: http://localhost:3001/auth/oauth/google
3. You should be redirected to Google's login page
4. After successful login, you'll be redirected back with tokens

## API Endpoints

### Initiate Google OAuth
```
GET /auth/oauth/google
```
Redirects user to Google's OAuth consent page

### OAuth Callback (handled automatically)
```
GET /auth/oauth/google/callback
```
Processes the OAuth callback and generates JWT tokens

### Link Existing Account
```
POST /auth/oauth/link/google
Headers: Authorization: Bearer <jwt-token>
```
Links a Google account to an existing user

### Unlink Google Account
```
DELETE /auth/oauth/unlink/google
Headers: Authorization: Bearer <jwt-token>
```
Removes Google OAuth from user account

### Check OAuth Status
```
GET /auth/oauth/status
Headers: Authorization: Bearer <jwt-token>
```
Returns the OAuth linking status for the current user

## Frontend Integration

### Login Button
```javascript
const handleGoogleLogin = () => {
  window.location.href = 'http://localhost:3001/auth/oauth/google';
};
```

### Handle Success Callback
```javascript
// On /auth/success page
const urlParams = new URLSearchParams(window.location.search);
const accessToken = urlParams.get('token');
const refreshToken = urlParams.get('refreshToken');

// Store tokens securely
localStorage.setItem('accessToken', accessToken);
localStorage.setItem('refreshToken', refreshToken);

// Redirect to dashboard
window.location.href = '/dashboard';
```

### Handle Error Callback
```javascript
// On /auth/error page
const urlParams = new URLSearchParams(window.location.search);
const error = urlParams.get('message');
const provider = urlParams.get('provider');

// Display error to user
console.error(`OAuth error from ${provider}: ${error}`);
```

## Security Considerations

1. **Environment Variables**: Never commit OAuth credentials to version control
2. **HTTPS Required**: In production, always use HTTPS for OAuth callbacks
3. **CSRF Protection**: Implement CSRF tokens for OAuth state parameter
4. **Token Storage**: Store tokens securely (HttpOnly cookies in production)
5. **Scope Limitations**: Only request necessary OAuth scopes

## Troubleshooting

### Common Issues

1. **Redirect URI Mismatch**
   - Ensure the callback URL in Google Console matches exactly
   - Check for trailing slashes and protocol (http vs https)

2. **Invalid Client**
   - Verify CLIENT_ID and CLIENT_SECRET are correct
   - Check if the OAuth consent screen is configured

3. **Access Blocked**
   - Ensure the Google+ API is enabled
   - Check if the project has billing enabled (for production)

4. **Session Issues**
   - Verify SESSION_SECRET is set in environment
   - Check Redis connection for session storage