#!/bin/bash
# Script to check if all required environment variables are set

echo "Checking environment variables..."

REQUIRED_VARS=(
  "NODE_ENV"
  "DATABASE_URL"
  "REDIS_URL"
  "JWT_SECRET"
)

MISSING_VARS=()

for VAR in "${REQUIRED_VARS[@]}"; do
  if [ -z "${!VAR}" ]; then
    MISSING_VARS+=($VAR)
  fi
done

if [ ${#MISSING_VARS[@]} -gt 0 ]; then
  echo "❌ Missing required environment variables:"
  printf '%s\n' "${MISSING_VARS[@]}"
  echo ""
  echo "Please set these variables in your .env file"
  exit 1
else
  echo "✅ All required environment variables are set"
fi

# Check optional but recommended variables
OPTIONAL_VARS=(
  "STRIPE_SECRET_KEY"
  "SENDGRID_API_KEY"
  "TWILIO_ACCOUNT_SID"
)

MISSING_OPTIONAL=()

for VAR in "${OPTIONAL_VARS[@]}"; do
  if [ -z "${!VAR}" ]; then
    MISSING_OPTIONAL+=($VAR)
  fi
done

if [ ${#MISSING_OPTIONAL[@]} -gt 0 ]; then
  echo "⚠️  Missing optional environment variables (some features may not work):"
  printf '%s\n' "${MISSING_OPTIONAL[@]}"
fi