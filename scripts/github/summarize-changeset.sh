#!/bin/bash
# Usage: summarize-changeset.sh <stack-name> <change-set-name>
#
# Prints a Markdown summary of a CloudFormation change set, for the GitHub job summary of the plan job:
# every resource change, and a separate list of the changes that touch IAM or security groups, which are the
# ones the CDK would ask about when run with a terminal.
set -e
STACK_NAME="$1"
CHANGESET_NAME="$2"
if [ -z "$STACK_NAME" ] || [ -z "$CHANGESET_NAME" ]; then
    echo "Usage: $0 <stack-name> <change-set-name>" >&2
    exit 1
fi

CHANGES=$(aws cloudformation describe-change-set \
    --stack-name "$STACK_NAME" \
    --change-set-name "$CHANGESET_NAME" \
    --query 'Changes[].ResourceChange' \
    --output json)

TOTAL=$(echo "$CHANGES" | jq 'length')
echo "## Change set \`$CHANGESET_NAME\` for \`$STACK_NAME\`"
echo ""
if [ "$TOTAL" = "0" ]; then
    echo "No resource changes."
    exit 0
fi

echo "$TOTAL resource change(s). Applying runs exactly this change set."
echo ""
SENSITIVE=$(echo "$CHANGES" | jq '[.[] | select(.ResourceType | test("^AWS::IAM::|^AWS::EC2::SecurityGroup"))]')
if [ "$SENSITIVE" != "[]" ]; then
    echo "### IAM and security group changes (read these before approving)"
    echo ""
    echo "| Resource | Type | Action | Replacement |"
    echo "|---|---|---|---|"
    echo "$SENSITIVE" | jq -r '.[] | "| `\(.LogicalResourceId)` | \(.ResourceType) | \(.Action) | \(.Replacement // "-") |"'
    echo ""
fi

echo "### All changes"
echo ""
echo "| Resource | Type | Action | Replacement |"
echo "|---|---|---|---|"
echo "$CHANGES" | jq -r '.[] | "| `\(.LogicalResourceId)` | \(.ResourceType) | \(.Action) | \(.Replacement // "-") |"'
