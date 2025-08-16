#!/bin/bash
# LocalStack initialization script
# This script runs automatically when LocalStack starts and creates AWS resources

echo "Initializing LocalStack AWS resources..."

# Wait for LocalStack to be ready
sleep 5

# Configure AWS CLI for LocalStack
export AWS_ACCESS_KEY_ID=test
export AWS_SECRET_ACCESS_KEY=test
export AWS_DEFAULT_REGION=us-east-1
export AWS_ENDPOINT_URL=http://localhost:4566

# Create S3 buckets
echo "Creating S3 buckets..."
awslocal s3 mb s3://luxury-resale-images
awslocal s3 mb s3://luxury-resale-scraped-data
awslocal s3 mb s3://luxury-resale-backups
awslocal s3 mb s3://luxury-resale-exports

# Set bucket policies for public read on images bucket
awslocal s3api put-bucket-policy --bucket luxury-resale-images --policy '{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadGetObject",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::luxury-resale-images/*"
    }
  ]
}'

# Enable versioning on backups bucket
awslocal s3api put-bucket-versioning --bucket luxury-resale-backups \
  --versioning-configuration Status=Enabled

# Create SQS queues
echo "Creating SQS queues..."
awslocal sqs create-queue --queue-name luxury-scraper-queue
awslocal sqs create-queue --queue-name luxury-notification-queue
awslocal sqs create-queue --queue-name luxury-analytics-queue
awslocal sqs create-queue --queue-name luxury-scraper-dlq
awslocal sqs create-queue --queue-name luxury-notification-dlq

# Set DLQ for main queues
awslocal sqs set-queue-attributes --queue-url http://localhost:4566/000000000000/luxury-scraper-queue \
  --attributes '{
    "RedrivePolicy": "{\"deadLetterTargetArn\":\"arn:aws:sqs:us-east-1:000000000000:luxury-scraper-dlq\",\"maxReceiveCount\":\"3\"}"
  }'

awslocal sqs set-queue-attributes --queue-url http://localhost:4566/000000000000/luxury-notification-queue \
  --attributes '{
    "RedrivePolicy": "{\"deadLetterTargetArn\":\"arn:aws:sqs:us-east-1:000000000000:luxury-notification-dlq\",\"maxReceiveCount\":\"3\"}"
  }'

# Create DynamoDB tables
echo "Creating DynamoDB tables..."

# Scraping state table
awslocal dynamodb create-table \
  --table-name luxury-scraping-state \
  --attribute-definitions \
    AttributeName=platform,AttributeType=S \
    AttributeName=lastScrapedAt,AttributeType=N \
  --key-schema \
    AttributeName=platform,KeyType=HASH \
  --global-secondary-indexes \
    "IndexName=LastScrapedIndex,Keys=[{AttributeName=platform,KeyType=HASH},{AttributeName=lastScrapedAt,KeyType=RANGE}],Projection={ProjectionType=ALL},ProvisionedThroughput={ReadCapacityUnits=5,WriteCapacityUnits=5}" \
  --provisioned-throughput ReadCapacityUnits=5,WriteCapacityUnits=5

# User sessions table
awslocal dynamodb create-table \
  --table-name luxury-user-sessions \
  --attribute-definitions \
    AttributeName=sessionId,AttributeType=S \
    AttributeName=userId,AttributeType=S \
    AttributeName=expiresAt,AttributeType=N \
  --key-schema \
    AttributeName=sessionId,KeyType=HASH \
  --global-secondary-indexes \
    "IndexName=UserIdIndex,Keys=[{AttributeName=userId,KeyType=HASH}],Projection={ProjectionType=ALL},ProvisionedThroughput={ReadCapacityUnits=5,WriteCapacityUnits=5}" \
  --provisioned-throughput ReadCapacityUnits=5,WriteCapacityUnits=5

# Create SNS topics
echo "Creating SNS topics..."
awslocal sns create-topic --name luxury-price-drops
awslocal sns create-topic --name luxury-new-listings
awslocal sns create-topic --name luxury-system-alerts

# Create Secrets Manager secrets
echo "Creating secrets..."
awslocal secretsmanager create-secret --name luxury/stripe/api-key \
  --secret-string '{"apiKey":"sk_test_placeholder"}'

awslocal secretsmanager create-secret --name luxury/paypal/credentials \
  --secret-string '{"clientId":"test_client","clientSecret":"test_secret"}'

awslocal secretsmanager create-secret --name luxury/jwt/secret \
  --secret-string '{"secret":"development-jwt-secret-key"}'

# Create Lambda function placeholder
echo "Creating Lambda functions..."

# Create a simple Lambda function for image processing
cat > /tmp/image-processor.py << 'EOF'
import json

def handler(event, context):
    print(f"Processing image: {json.dumps(event)}")
    return {
        'statusCode': 200,
        'body': json.dumps({
            'message': 'Image processed successfully',
            'event': event
        })
    }
EOF

cd /tmp && zip image-processor.zip image-processor.py

awslocal lambda create-function \
  --function-name luxury-image-processor \
  --runtime python3.9 \
  --handler image-processor.handler \
  --role arn:aws:iam::000000000000:role/lambda-role \
  --zip-file fileb:///tmp/image-processor.zip

# Create CloudWatch log groups
echo "Creating CloudWatch log groups..."
awslocal logs create-log-group --log-group-name /aws/lambda/luxury-image-processor
awslocal logs create-log-group --log-group-name /luxury/api-gateway
awslocal logs create-log-group --log-group-name /luxury/payment-service
awslocal logs create-log-group --log-group-name /luxury/notification-service
awslocal logs create-log-group --log-group-name /luxury/scraper-service

echo "LocalStack initialization complete!"
echo ""
echo "Resources created:"
echo "- S3 Buckets: luxury-resale-images, luxury-resale-scraped-data, luxury-resale-backups, luxury-resale-exports"
echo "- SQS Queues: scraper, notification, analytics (with DLQs)"
echo "- DynamoDB Tables: scraping-state, user-sessions"
echo "- SNS Topics: price-drops, new-listings, system-alerts"
echo "- Secrets: stripe/api-key, paypal/credentials, jwt/secret"
echo "- Lambda: luxury-image-processor"
echo "- CloudWatch Log Groups: Multiple service logs"