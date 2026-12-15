#!/bin/bash
# Usage: execute-changeset.sh <stack-name> <change-set-name>
#
# Executes a change set that an earlier job created and validated, waits for the stack to settle and prints
# the stack outputs. Fails when the change set can no longer be executed (for example because the stack was
# changed after the plan), or when the stack update fails or rolls back.
set -e
STACK_NAME="$1"
CHANGESET_NAME="$2"
if [ -z "$STACK_NAME" ] || [ -z "$CHANGESET_NAME" ]; then
    echo "Usage: $0 <stack-name> <change-set-name>"
    exit 1
fi

echo "🚀 Executing change set $CHANGESET_NAME on stack $STACK_NAME"
aws cloudformation execute-change-set \
    --stack-name "$STACK_NAME" \
    --change-set-name "$CHANGESET_NAME"

STATUS=""
for _ in $(seq 1 240); do
    sleep 15
    STATUS=$(aws cloudformation describe-stacks \
        --stack-name "$STACK_NAME" \
        --query 'Stacks[0].StackStatus' --output text)
    case "$STATUS" in
        *_IN_PROGRESS) ;;
        *) break ;;
    esac
done

echo "Stack status: $STATUS"
case "$STATUS" in
    CREATE_COMPLETE|UPDATE_COMPLETE)
        aws cloudformation describe-stacks \
            --stack-name "$STACK_NAME" \
            --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
        echo "✅ Deployed"
        ;;
    *)
        echo "❌ The stack did not reach a complete state. Failed resource events:"
        # shellcheck disable=SC2016 # the backticks belong to the JMESPath literal
        aws cloudformation describe-stack-events \
            --stack-name "$STACK_NAME" \
            --query 'StackEvents[?contains(ResourceStatus, `FAILED`)].[LogicalResourceId,ResourceStatus,ResourceStatusReason]' \
            --output text | head -20
        exit 1
        ;;
esac
