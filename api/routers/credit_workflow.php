<?php

$creditWorkflow = null;

switch ($action) {
    case 'credit_workflow_bootstrap':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->bootstrap();
        break;
    case 'credit_workflow_products':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->products();
        break;
    case 'credit_workflow_product_save':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveProduct(readJsonBody());
        break;
    case 'credit_workflow_create':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->create(readJsonBody());
        break;
    case 'credit_workflow_list':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->list($_GET);
        break;
    case 'credit_workflow_agenda':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->agenda();
        break;
    case 'credit_workflow_detail':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->detail($_GET);
        break;
    case 'credit_workflow_assign':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->assign(readJsonBody());
        break;
    case 'credit_workflow_follow_up':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->followUp(readJsonBody());
        break;
    case 'credit_workflow_rac':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->saveRac(readJsonBody());
        break;
    case 'credit_workflow_finalize':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST.', null);
        AuthMiddleware::require();
        $creditWorkflow = new CreditWorkflowController();
        $creditWorkflow->finalize(readJsonBody());
        break;
    default:
        return false;
}

return true;
